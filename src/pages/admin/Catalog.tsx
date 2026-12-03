import { useState } from "react"
import { Search, Pencil, X, ChevronDown, Plus, Trash2 } from "lucide-react"
import * as api from "../../lib/api"
import { useLoad } from "../../lib/useLoad"
import PageHeader from "../../components/PageHeader"
import DataState from "../../components/DataState"
import ServiceMark from "../../components/ServiceMark"
import PriceInput from "../../components/PriceInput"
import { cycleName, parsePriceInput } from "../../lib/format"
import { CATEGORIES } from "../../data/catalog"
import type { CatalogPlan, CatalogService } from "../../types"

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL"
})

export default function AdminCatalog() {
  const { data, error, reload } = useLoad(api.listCatalog)
  const [search, setSearch] = useState("")
  const [expandedServiceId, setExpandedServiceId] = useState<number | null>(null)
    
  const [editing, setEditing] = useState<{
    serviceId: number
    serviceName: string
    plan: CatalogPlan
    } | null>(null)

    const [newPrice, setNewPrice] = useState("")
    const [saving, setSaving] = useState(false)
    const [saveError, setSaveError] = useState("")
    const [successMessage, setSuccessMessage] = useState("")
    const [creating, setCreating] = useState(false)
  


  const filtered = (data ?? []).filter(service =>
    service.name.toLowerCase().includes(
      search.trim().toLowerCase()
    )
  )


    const handleSavePrice = async (
    e: React.FormEvent<HTMLFormElement>
    ) => {
    e.preventDefault()

    if (!editing || saving) return

    const price = parsePriceInput(newPrice)

    if (price === null || price > 999999) {
        setSaveError("Informe um preço válido.")
        return
    }

    setSaving(true)
    setSaveError("")

    try {
        await api.adminUpdateCatalogPrice(
        editing.serviceId,
        {
            label: editing.plan.label,
            cycle: editing.plan.cycle,
            price
        }
        )

        reload()
        setEditing(null)
        setSuccessMessage("Preço atualizado com sucesso!")
    } catch (err) {
        setSaveError(
        err instanceof Error
            ? err.message
            : "Não foi possível atualizar o preço."
        )
    } finally {
        setSaving(false)
    }
    }

  return (
    <div className="min-h-full pb-24 md:pb-10">
      <PageHeader
        eyebrow="Administração"
        title="Assinaturas"
        description="Gerencie os preços de referência dos serviços disponíveis no catálogo do GastoZero."
      />

      <div className="px-4 md:px-10 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative w-full sm:max-w-sm">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="text"
              placeholder="Buscar serviço"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="input pl-10"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setSuccessMessage("")
              setCreating(true)
            }}
            className="btn-primary sm:ml-auto"
          >
            <Plus size={16} />
            Nova assinatura
          </button>
        </div>

        
        {successMessage && (
        <p
            role="status"
            className="text-sm font-medium text-brand"
        >
            {successMessage}
        </p>
        )}


        {!data ? (
          <DataState error={error} />
        ) : (
          <div className="card divide-y divide-line">            
            {filtered.map(service => {
              const expanded = expandedServiceId === service.id

              return (
                <div
                  key={service.id}
                  className="p-4 md:p-5"
                >
                  {/* Cabeçalho clicável do serviço */}
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedServiceId(
                        expanded ? null : service.id
                      )
                    }
                    aria-expanded={expanded}
                    className="w-full flex items-center gap-3 text-left cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    <ServiceMark
                      name={service.name}
                      color={service.color}
                      size="md"
                    />

                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-ink">
                        {service.name}
                      </h3>

                      <p className="text-xs text-muted mt-0.5">
                        {service.category} · {service.plans.length} {
                          service.plans.length === 1 ? "plano" : "planos"
                        }
                      </p>
                    </div>

                    <ChevronDown
                      size={19}
                      className={`text-muted transition-transform duration-200 ${
                        expanded ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {/* Planos: aparecem somente quando expandido */}
                  {expanded && (
                    <div className="space-y-2 mt-4">
                      {service.plans.map((plan, index) => (
                        <div
                          key={`${plan.label}-${plan.cycle}-${index}`}
                          className="flex items-center justify-between gap-3 rounded-lg border border-line p-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-ink">
                              {plan.label}
                            </p>

                            <p className="text-xs text-muted">
                              Referência: {plan.priceUpdatedAt ?? "Não informada"}
                            </p>
                          </div>

                          <div className="flex items-center gap-4">
                            <div className="text-right">
                              <p className="num font-semibold text-ink">
                                {brl.format(plan.price)}
                              </p>

                              <p className="text-xs text-muted">
                                {cycleName(plan.cycle)}
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setEditing({
                                  serviceId: service.id,
                                  serviceName: service.name,
                                  plan
                                })

                                setNewPrice(
                                  plan.price.toFixed(2).replace(".", ",")
                                )

                                setSaveError("")
                                setSuccessMessage("")
                              }}
                              className="btn-secondary px-3 py-2"
                              aria-label={`Editar preço de ${service.name} - ${plan.label}`}
                            >
                              <Pencil size={15} />

                              <span className="hidden sm:inline">
                                Editar
                              </span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}

          </div>
        )}
      </div>

       
        {creating && (
          <NewServiceModal
            categories={[...new Set([...CATEGORIES, ...(data ?? []).map(s => s.category)])]}
            onClose={() => setCreating(false)}
            onCreated={service => {
              setCreating(false)
              setSearch("")
              setExpandedServiceId(service.id)
              setSuccessMessage(`${service.name} foi adicionado ao catálogo.`)
              reload()
            }}
          />
        )}

        {editing && (
        <div className="modal-backdrop">
            <form
            onSubmit={handleSavePrice}
            className="card w-full max-w-md p-6 shadow-2xl"
            >
            <div className="flex items-start justify-between mb-5">
                <div>
                <h2 className="text-xl font-bold text-ink">
                    Editar preço
                </h2>

                <p className="text-sm text-muted mt-1">
                    {editing.serviceName} · {editing.plan.label}
                </p>
                </div>

                <button
                type="button"
                onClick={() => setEditing(null)}
                disabled={saving}
                className="text-muted hover:text-ink cursor-pointer"
                aria-label="Fechar"
                >
                <X size={20} />
                </button>
            </div>

            <div className="space-y-4">
                <div>
                <label className="label">
                    Preço atual
                </label>

                <p className="num text-lg font-semibold text-ink">
                    {brl.format(editing.plan.price)}
                </p>
                </div>

                <div>
                <label
                    htmlFor="admin-new-price"
                    className="label"
                >
                    Novo preço (R$)
                </label>

                <PriceInput
                    id="admin-new-price"
                    value={newPrice}
                    onChange={value => {
                    setNewPrice(value)
                    setSaveError("")
                    }}
                    placeholder="Ex.: 49,90"
                    required
                    autoFocus
                />
                </div>

                <p className="text-xs text-muted leading-relaxed">
                O novo valor será utilizado como referência no catálogo.
                Os preços personalizados dos usuários serão preservados.
                </p>

                {saveError && (
                <p
                    role="alert"
                    className="text-sm text-danger"
                >
                    {saveError}
                </p>
                )}

                <div className="flex gap-3 pt-2">
                <button
                    type="button"
                    onClick={() => setEditing(null)}
                    disabled={saving}
                    className="btn-secondary flex-1"
                >
                    Cancelar
                </button>

                <button
                    type="submit"
                    disabled={saving}
                    className="btn-primary flex-1"
                >
                    {saving ? "Salvando..." : "Salvar preço"}
                </button>
                </div>
            </div>
            </form>
        </div>
        )}
 

    </div>
  )
}

const OTHER_CATEGORY = "__other__"

interface PlanDraft {
  /** Chave estável para a lista do React. */
  key: number
  label: string
  price: string
  cycle: "monthly" | "yearly"
}

let planKey = 0
const emptyPlan = (): PlanDraft => ({ key: ++planKey, label: "", price: "", cycle: "monthly" })

interface NewServiceModalProps {
  categories: string[]
  onClose: () => void
  onCreated: (service: CatalogService) => void
}

/** Cadastro de um serviço novo no catálogo, com um ou mais planos. */
function NewServiceModal({ categories, onClose, onCreated }: NewServiceModalProps) {
  const [name, setName] = useState("")
  const [category, setCategory] = useState(categories[0] ?? OTHER_CATEGORY)
  const [customCategory, setCustomCategory] = useState("")
  const [color, setColor] = useState("#10B981")
  const [plans, setPlans] = useState<PlanDraft[]>(() => [emptyPlan()])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const updatePlan = (key: number, changes: Partial<PlanDraft>) => {
    setPlans(prev => prev.map(p => (p.key === key ? { ...p, ...changes } : p)))
    setError("")
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return

    const finalCategory = category === OTHER_CATEGORY ? customCategory.trim() : category
    if (!name.trim()) return setError("Informe o nome do serviço.")
    if (!finalCategory) return setError("Informe a categoria.")

    const parsedPlans: CatalogPlan[] = []
    for (const plan of plans) {
      if (!plan.label.trim()) return setError("Dê um nome a todos os planos.")
      const price = parsePriceInput(plan.price)
      if (price === null || price > 999999) {
        return setError(`Informe um preço válido para o plano "${plan.label.trim()}".`)
      }
      parsedPlans.push({ label: plan.label.trim(), price, cycle: plan.cycle })
    }

    setSaving(true)
    setError("")
    try {
      const service = await api.adminCreateCatalogService({
        name: name.trim(),
        category: finalCategory,
        color,
        plans: parsedPlans,
      })
      onCreated(service)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível cadastrar o serviço.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={e => e.target === e.currentTarget && !saving && onClose()}>
      <form
        onSubmit={handleSubmit}
        noValidate
        className="card w-full max-w-lg p-6 shadow-2xl max-h-[90vh] flex flex-col"
      >
        <div className="flex items-start justify-between mb-5">
          <div className="flex items-center gap-3">
            <ServiceMark name={name.trim() || "?"} color={color} size="md" />
            <div>
              <h2 className="text-xl font-bold text-ink">Nova assinatura</h2>
              <p className="text-sm text-muted mt-0.5">Serviço disponível para todos no catálogo.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="text-muted hover:text-ink cursor-pointer"
            aria-label="Fechar"
          >
            <X size={20} />
          </button>
        </div>

        <div className="overflow-y-auto -mx-1 px-1 space-y-4">
          <div>
            <label htmlFor="new-service-name" className="label">
              Nome do serviço
            </label>
            <input
              id="new-service-name"
              value={name}
              onChange={e => {
                setName(e.target.value)
                setError("")
              }}
              placeholder="Ex.: Paramount+"
              className="input"
              maxLength={80}
              autoFocus
            />
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
            <div>
              <label htmlFor="new-service-category" className="label">
                Categoria
              </label>
              <select
                id="new-service-category"
                value={category}
                onChange={e => setCategory(e.target.value)}
                className="input"
              >
                {categories.map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value={OTHER_CATEGORY}>Outra...</option>
              </select>
            </div>
            <div>
              <label htmlFor="new-service-color" className="label">
                Cor
              </label>
              <input
                id="new-service-color"
                type="color"
                value={color}
                onChange={e => setColor(e.target.value)}
                className="input h-[42px] w-16 p-1 cursor-pointer"
              />
            </div>
          </div>

          {category === OTHER_CATEGORY && (
            <div>
              <label htmlFor="new-service-custom-category" className="label">
                Qual categoria?
              </label>
              <input
                id="new-service-custom-category"
                value={customCategory}
                onChange={e => setCustomCategory(e.target.value)}
                placeholder="Ex.: Educação"
                className="input"
                maxLength={40}
              />
            </div>
          )}

          <div>
            <p className="label">Planos</p>
            <div className="space-y-2">
              {plans.map((plan, index) => (
                <div key={plan.key} className="grid grid-cols-[minmax(0,1fr)_96px_104px_auto] gap-2 items-center">
                  <input
                    value={plan.label}
                    onChange={e => updatePlan(plan.key, { label: e.target.value })}
                    placeholder="Nome do plano"
                    aria-label={`Nome do plano ${index + 1}`}
                    className="input"
                    maxLength={80}
                  />
                  <PriceInput
                    value={plan.price}
                    onChange={value => updatePlan(plan.key, { price: value })}
                    aria-label={`Preço do plano ${index + 1} (R$)`}
                  />
                  <select
                    value={plan.cycle}
                    onChange={e => updatePlan(plan.key, { cycle: e.target.value as PlanDraft["cycle"] })}
                    aria-label={`Periodicidade do plano ${index + 1}`}
                    className="input"
                  >
                    <option value="monthly">Mensal</option>
                    <option value="yearly">Anual</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setPlans(prev => prev.filter(p => p.key !== plan.key))}
                    disabled={plans.length === 1}
                    aria-label={`Remover plano ${index + 1}`}
                    title="Remover plano"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-danger hover:bg-sunken transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPlans(prev => [...prev, emptyPlan()])}
              disabled={plans.length >= 20}
              className="btn-secondary mt-3 px-3 py-2"
            >
              <Plus size={15} />
              Adicionar plano
            </button>
          </div>

          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </div>

        <div className="flex gap-3 pt-5">
          <button type="button" onClick={onClose} disabled={saving} className="btn-secondary flex-1">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary flex-1">
            {saving ? "Cadastrando..." : "Cadastrar serviço"}
          </button>
        </div>
      </form>
    </div>
  )
}
