import { Router } from "express"
import bcrypt from "bcryptjs"
import mongoose, { isValidObjectId } from "mongoose"
import { requireAdmin, requireAuth, type AuthRequest } from "../middleware/auth.js"
import { User } from "../models/User.js"
import { Subscription } from "../models/Subscription.js"
import { monthlyCost } from "../../src/lib/format.js"
import { Service } from "../models/Service.js"
import { parseFields, updatesFor } from "../lib/subscriptionFields.js"

const router = Router()
router.use(requireAuth, requireAdmin)

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const NOT_ADMIN = { role: { $ne: "admin" as const } }

/** Quantos meses o gráfico de crescimento mostra (incluindo o atual). */
const GROWTH_MONTHS = 6

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`

/** Conta cadastros de usuários e de assinaturas por mês nos últimos GROWTH_MONTHS meses. */
function growthByMonth(userDates: Date[], subDates: Date[]) {
  const now = new Date()
  const points = Array.from({ length: GROWTH_MONTHS }, (_, i) => ({
    month: monthKey(new Date(now.getFullYear(), now.getMonth() - (GROWTH_MONTHS - 1 - i), 1)),
    users: 0,
    subscriptions: 0,
  }))
  const byKey = new Map(points.map(p => [p.month, p]))
  for (const d of userDates) {
    const p = byKey.get(monthKey(new Date(d)))
    if (p) p.users++
  }
  for (const d of subDates) {
    const p = byKey.get(monthKey(new Date(d)))
    if (p) p.subscriptions++
  }
  return points
}

const summary = (u: { id: string; name: string; email: string; createdAt: Date }) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  createdAt: u.createdAt,
})

/** Usuários padrão com quantidade de assinaturas e gasto mensal das ativas. */
router.get("/users", async (_req, res) => {
  const users = await User.find(NOT_ADMIN).sort({ createdAt: -1 })
  const subs = await Subscription.find({ user: { $in: users.map(u => u._id) } }).lean()

  const totals: Record<string, { subscriptions: number; monthlyTotal: number }> = {}
  for (const s of subs) {
    const t = (totals[String(s.user)] ??= { subscriptions: 0, monthlyTotal: 0 })
    t.subscriptions++
    if (s.status === "active") t.monthlyTotal += monthlyCost(s.price, s.cycle)
  }

  res.json(users.map(u => ({ ...summary(u), ...(totals[u.id] ?? { subscriptions: 0, monthlyTotal: 0 }) })))
})

/**
 * Cria uma conta (usuário padrão ou admin) a partir do corpo da requisição.
 * Devolve o erro com o status HTTP, ou o usuário criado.
 */
type CreateAccountResult = { status: number; error: string } | { user: InstanceType<typeof User> }

async function createAccount(body: unknown, role: "user" | "admin"): Promise<CreateAccountResult> {
  const { name, email, password } = (body ?? {}) as Record<string, unknown>

  if (typeof name !== "string" || !name.trim()) {
    return { status: 400, error: "Nome é obrigatório." }
  }
  if (typeof email !== "string" || !EMAIL_RE.test(email.trim())) {
    return { status: 400, error: "E-mail inválido." }
  }
  if (typeof password !== "string" || password.length < 6) {
    return { status: 400, error: "Senha deve ter ao menos 6 caracteres." }
  }

  const normalizedEmail = email.trim().toLowerCase()
  if (await User.exists({ email: normalizedEmail })) {
    return { status: 409, error: "Já existe uma conta com este e-mail." }
  }

  const passwordHash = await bcrypt.hash(password, 10)
  const user = await User.create({ name: name.trim(), email: normalizedEmail, passwordHash, role })
  return { user }
}

/** Cadastra um usuário padrão pelo painel; ele entra com o e-mail e a senha inicial. */
router.post("/users", async (req, res) => {
  const result = await createAccount(req.body, "user")
  if ("error" in result) return res.status(result.status).json({ error: result.error })
  res.status(201).json({ ...summary(result.user), subscriptions: 0, monthlyTotal: 0 })
})

const USER_NOT_FOUND = { error: "Usuário não encontrado." }
const SUB_NOT_FOUND = { error: "Assinatura não encontrada." }

/** Usuário padrão pelo id da rota, ou null. Admins não são gerenciados por aqui. */
async function findStandardUser(rawId: unknown) {
  const id = String(rawId)
  if (!isValidObjectId(id)) return null
  return User.findOne({ _id: id, ...NOT_ADMIN })
}

/** Aplica nome e e-mail enviados (os ausentes ficam como estão). Devolve o erro, ou null se deu certo. */
async function applyAccountUpdates(user: InstanceType<typeof User>, body: unknown) {
  const { name, email } = (body ?? {}) as Record<string, unknown>

  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim()) {
      return { status: 400, error: "Nome é obrigatório." }
    }
    user.name = name.trim()
  }

  if (email !== undefined) {
    if (typeof email !== "string" || !EMAIL_RE.test(email.trim())) {
      return { status: 400, error: "E-mail inválido." }
    }
    const normalizedEmail = email.trim().toLowerCase()
    if (normalizedEmail !== user.email) {
      if (await User.exists({ email: normalizedEmail })) {
        return { status: 409, error: "Já existe uma conta com este e-mail." }
      }
      user.email = normalizedEmail
    }
  }

  return null
}

router.patch("/users/:id", async (req, res) => {
  const user = await findStandardUser(req.params.id)
  if (!user) return res.status(404).json(USER_NOT_FOUND)

  const failure = await applyAccountUpdates(user, req.body)
  if (failure) return res.status(failure.status).json({ error: failure.error })

  await user.save()
  res.json(summary(user))
})

/** Exclui a conta e todas as assinaturas dela. */
router.delete("/users/:id", async (req, res) => {
  const user = await findStandardUser(req.params.id)
  if (!user) return res.status(404).json(USER_NOT_FOUND)

  await Subscription.deleteMany({ user: user._id })
  await user.deleteOne()
  res.status(204).end()
})

router.get("/users/:id/subscriptions", async (req, res) => {
  const user = await findStandardUser(req.params.id)
  if (!user) return res.status(404).json(USER_NOT_FOUND)
  const subs = await Subscription.find({ user: user._id }).sort({ createdAt: 1 })
  res.json(subs)
})

router.patch("/users/:id/subscriptions/:subId", async (req, res) => {
  const subId = String(req.params.subId)
  if (!isValidObjectId(subId)) return res.status(404).json(SUB_NOT_FOUND)
  const user = await findStandardUser(req.params.id)
  if (!user) return res.status(404).json(USER_NOT_FOUND)

  const parsed = parseFields(req.body, true)
  if ("error" in parsed) return res.status(400).json({ error: parsed.error })

  const sub = await Subscription.findOneAndUpdate(
    { _id: subId, user: user._id },
    { $set: updatesFor(parsed.data) },
    { new: true, runValidators: true },
  )
  if (!sub) return res.status(404).json(SUB_NOT_FOUND)
  res.json(sub)
})

router.delete("/users/:id/subscriptions/:subId", async (req, res) => {
  const subId = String(req.params.subId)
  if (!isValidObjectId(subId)) return res.status(404).json(SUB_NOT_FOUND)
  const user = await findStandardUser(req.params.id)
  if (!user) return res.status(404).json(USER_NOT_FOUND)

  const result = await Subscription.deleteOne({ _id: subId, user: user._id })
  if (result.deletedCount === 0) return res.status(404).json(SUB_NOT_FOUND)
  res.status(204).end()
})

/** Indicadores gerais considerando só as assinaturas ativas dos usuários padrão. */
router.get("/stats", async (_req, res) => {
  const users = await User.find(NOT_ADMIN).select("_id createdAt").lean()
  const userIds = users.map(u => u._id)
  const subs = await Subscription.find({ user: { $in: userIds }, status: "active" }).lean()
  // Crescimento conta todas as assinaturas criadas (ativas e pausadas).
  const allSubDates = await Subscription.find({ user: { $in: userIds } }).select("createdAt").lean()

  const group = (key: "category" | "name") => {
    const map: Record<string, { name: string; count: number; value: number }> = {}
    for (const s of subs) {
      const g = (map[s[key]] ??= { name: s[key], count: 0, value: 0 })
      g.count++
      g.value += monthlyCost(s.price, s.cycle)
    }
    return Object.values(map)
  }

  const monthlyTotal = subs.reduce((sum, s) => sum + monthlyCost(s.price, s.cycle), 0)
  const payingUsers = new Set(subs.map(s => String(s.user))).size

  res.json({
    users: users.length,
    payingUsers,
    activeSubscriptions: subs.length,
    monthlyTotal,
    avgPerUser: payingUsers ? monthlyTotal / payingUsers : 0,
    byCategory: group("category").sort((a, b) => b.value - a.value),
    services: group("name").sort((a, b) => b.count - a.count || b.value - a.value),
    growth: growthByMonth(
      users.map(u => u.createdAt),
      allSubDates.map(s => s.createdAt),
    ),
  })
})

router.get("/admins", async (_req, res) => {
  const admins = await User.find({ role: "admin" }).sort({ createdAt: 1 })
  res.json(admins.map(summary))
})

router.post("/admins", async (req, res) => {
  const result = await createAccount(req.body, "admin")
  if ("error" in result) return res.status(result.status).json({ error: result.error })
  res.status(201).json(summary(result.user))
})

/**
 * Edita nome, e-mail e, opcionalmente, define uma nova senha para outro administrador.
 * A própria senha só muda em Configurações, que pede a senha atual.
 */
router.patch("/admins/:id", async (req: AuthRequest, res) => {
  const id = String(req.params.id)
  const admin = isValidObjectId(id) ? await User.findOne({ _id: id, role: "admin" }) : null
  if (!admin) return res.status(404).json({ error: "Administrador não encontrado." })

  const failure = await applyAccountUpdates(admin, req.body)
  if (failure) return res.status(failure.status).json({ error: failure.error })

  const { password } = req.body ?? {}
  if (password !== undefined && password !== "") {
    if (admin.id === req.userId) {
      return res.status(400).json({ error: "Para trocar a sua própria senha, use Configurações." })
    }
    if (typeof password !== "string" || password.length < 6) {
      return res.status(400).json({ error: "Senha deve ter ao menos 6 caracteres." })
    }
    admin.passwordHash = await bcrypt.hash(password, 10)
  }

  await admin.save()
  res.json(summary(admin))
})

const CATALOG_CYCLES = ["monthly", "yearly"]
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i
const MAX_PLANS = 20

/** Preço em reais com no máximo dois decimais. */
const isValidPrice = (price: unknown): price is number =>
  typeof price === "number" &&
  Number.isFinite(price) &&
  price >= 0 &&
  price <= 999999 &&
  Math.abs(Math.round(price * 100) - price * 100) < 0.000001

const today = () => new Date().toISOString().slice(0, 10)

/** Cadastra um novo serviço no catálogo oficial, com seus planos. */
router.post("/catalog", async (req, res) => {
  const { name, category, color, plans } = req.body ?? {}

  if (typeof name !== "string" || !name.trim() || name.trim().length > 80) {
    return res.status(400).json({ error: "Informe o nome do serviço." })
  }
  if (typeof category !== "string" || !category.trim() || category.trim().length > 40) {
    return res.status(400).json({ error: "Informe a categoria." })
  }
  if (typeof color !== "string" || !HEX_COLOR_RE.test(color)) {
    return res.status(400).json({ error: "Cor inválida." })
  }
  if (!Array.isArray(plans) || plans.length === 0 || plans.length > MAX_PLANS) {
    return res.status(400).json({ error: `Cadastre de 1 a ${MAX_PLANS} planos.` })
  }

  const priceUpdatedAt = today()
  const cleanPlans = []
  const seen = new Set<string>()
  for (const plan of plans) {
    const label = typeof plan?.label === "string" ? plan.label.trim() : ""
    if (!label || label.length > 80 || !CATALOG_CYCLES.includes(plan.cycle)) {
      return res.status(400).json({ error: "Preencha o nome e a periodicidade de todos os planos." })
    }
    if (!isValidPrice(plan.price)) {
      return res.status(400).json({ error: `Informe um preço válido para o plano "${label}".` })
    }
    // A edição de preço identifica o plano por nome + periodicidade.
    const key = `${label.toLowerCase()}|${plan.cycle}`
    if (seen.has(key)) {
      return res.status(400).json({ error: `O plano "${label}" está repetido.` })
    }
    seen.add(key)
    cleanPlans.push({ label, price: plan.price, cycle: plan.cycle, priceUpdatedAt })
  }

  const trimmedName = name.trim()
  const duplicate = await Service.findOne({ name: trimmedName })
    .collation({ locale: "pt", strength: 2 })
    .select("_id")
    .lean()
  if (duplicate) {
    return res.status(409).json({ error: "Já existe um serviço com este nome no catálogo." })
  }

  const last = await Service.findOne().sort({ id: -1 }).select("id").lean()
  const id = (last?.id ?? 0) + 1

  try {
    await Service.create({
      id,
      name: trimmedName,
      category: category.trim(),
      color: color.toUpperCase(),
      plans: cleanPlans,
    })
  } catch (err) {
    // Outro admin cadastrou um serviço ao mesmo tempo e pegou o mesmo id.
    if ((err as { code?: number }).code === 11000) {
      return res.status(409).json({ error: "Não foi possível cadastrar agora. Tente novamente." })
    }
    throw err
  }

  const service = await Service.findOne({ id }).select("id name category color plans -_id").lean()
  res.status(201).json(service)
})

/**
 * Atualiza o preço de um plano do catálogo oficial.
 * Acesso exclusivo para administradores.
 */

router.patch("/catalog/:serviceId/price", async (req, res) => {
  const serviceId = Number(req.params.serviceId)
  const { label, cycle, price } = req.body ?? {}

  if (!Number.isSafeInteger(serviceId) || serviceId <= 0) {
    return res.status(400).json({
      error: "Serviço inválido."
    })
  }

  if (
    typeof label !== "string" ||
    !label.trim() ||
    !["monthly", "yearly"].includes(cycle)
  ) {
    return res.status(400).json({
      error: "Plano inválido."
    })
  }

  if (!isValidPrice(price)) {
    return res.status(400).json({
      error: "Informe um preço válido."
    })
  }

  const updatedAt = today()

  // A transação mantém catálogo e assinaturas sincronizados.
  const result = await mongoose.connection.transaction(
    async session => {

      // 1. Atualiza o preço do plano oficial
      const service = await Service.findOneAndUpdate(
        {
          id: serviceId,
          plans: {
            $elemMatch: { label, cycle }
          }
        },
        {
          $set: {
            "plans.$.price": price,
            "plans.$.priceUpdatedAt": updatedAt
          }
        },
        {
          new: true,
          runValidators: true,
          session
        }
      )
        .select("id name category color plans -_id")
        .lean()

      if (!service) return null

      // 2. Atualiza apenas assinaturas que seguem o catálogo
      const sync = await Subscription.updateMany(
        {
          catalogServiceId: serviceId,
          plan: label,
          cycle,
          priceMode: "catalog"
        },
        {
          $set: { price }
        },
        { session }
      )

      return {
        service,
        subscriptionsUpdated: sync.modifiedCount
      }
    }
  )

  if (!result) {
    return res.status(404).json({
      error: "Serviço ou plano não encontrado."
    })
  }

  res.json({
    ...result.service,
    subscriptionsUpdated: result.subscriptionsUpdated
  })
})


export default router
