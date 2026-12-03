import { useState } from "react"
import { Pencil, UserPlus, X } from "lucide-react"
import type { AccountSummary } from "../../types"
import * as api from "../../lib/api"
import { useLoad } from "../../lib/useLoad"
import { formatDate } from "../../lib/format"
import PageHeader from "../../components/PageHeader"
import DataState from "../../components/DataState"
import Avatar from "../../components/Avatar"

const EMPTY = { name: "", email: "", password: "" }

interface Props {
  /** E-mail do admin logado, para marcar a própria conta. */
  currentEmail: string
  /** O admin editou a própria conta: atualiza o perfil exibido no menu. */
  onSelfUpdated: () => void
}

export default function Admins({ currentEmail, onSelfUpdated }: Props) {
  const { data, error, reload } = useLoad(api.adminListAdmins)
  const [form, setForm] = useState(EMPTY)
  const [formError, setFormError] = useState("")
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<AccountSummary | null>(null)
  const [notice, setNotice] = useState("")

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError("")
    setNotice("")
    setSaving(true)
    try {
      await api.adminCreateAdmin({ ...form, name: form.name.trim(), email: form.email.trim() })
      setForm(EMPTY)
      reload()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Não foi possível cadastrar o administrador.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-full pb-10">
      <PageHeader
        eyebrow="Administração"
        title="Administradores"
        description="Contas com acesso a este painel. Elas entram pela mesma tela de login, usando o próprio e-mail."
      />

      <div className="px-4 md:px-10 grid lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <div className="space-y-3">
          {notice && (
            <p role="status" className="text-sm font-medium text-brand">
              {notice}
            </p>
          )}

          {!data ? (
            <DataState error={error} />
          ) : (
            <ul className="card divide-y divide-line">
              {data.map(admin => {
                const isSelf = admin.email === currentEmail
                return (
                  <li key={admin.id} className="flex items-center gap-3 px-4 md:px-5 py-3.5">
                    <Avatar name={admin.name} />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-ink truncate">
                        {admin.name}
                        {isSelf && <span className="ml-2 text-xs font-medium text-muted">(você)</span>}
                      </p>
                      <p className="text-xs text-muted truncate">{admin.email}</p>
                    </div>
                    <span className="hidden sm:inline num text-xs text-muted">desde {formatDate(admin.createdAt)}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotice("")
                        setEditing(admin)
                      }}
                      className="btn-secondary px-3 py-2"
                      aria-label={`Editar ${admin.name}`}
                    >
                      <Pencil size={15} />
                      <span className="hidden sm:inline">Editar</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <form onSubmit={submit} noValidate className="card p-5 md:p-6 space-y-3">
          <h2 className="eyebrow mb-1">Novo administrador</h2>
          <div>
            <label htmlFor="admin-name" className="label">Nome</label>
            <input id="admin-name" value={form.name} onChange={set("name")} className="input" />
          </div>
          <div>
            <label htmlFor="admin-email" className="label">E-mail</label>
            <input id="admin-email" type="email" value={form.email} onChange={set("email")} className="input" />
          </div>
          <div>
            <label htmlFor="admin-password" className="label">Senha inicial</label>
            <input
              id="admin-password"
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={set("password")}
              placeholder="Mínimo de 6 caracteres"
              className="input"
            />
          </div>
          {formError && (
            <p role="alert" className="text-sm text-danger bg-danger-soft rounded-lg px-3 py-2.5">
              {formError}
            </p>
          )}
          <button type="submit" disabled={saving} className="btn-primary w-full">
            <UserPlus size={16} />
            {saving ? "Cadastrando..." : "Cadastrar administrador"}
          </button>
        </form>
      </div>

      {editing && (
        <EditAdminModal
          key={editing.id}
          admin={editing}
          isSelf={editing.email === currentEmail}
          onClose={() => setEditing(null)}
          onSaved={(updated, passwordChanged) => {
            setEditing(null)
            setNotice(
              passwordChanged
                ? `Dados de ${updated.name} atualizados, com nova senha.`
                : `Dados de ${updated.name} atualizados.`,
            )
            reload()
            if (editing.email === currentEmail) onSelfUpdated()
          }}
        />
      )}
    </div>
  )
}

interface EditAdminModalProps {
  admin: AccountSummary
  isSelf: boolean
  onClose: () => void
  onSaved: (admin: AccountSummary, passwordChanged: boolean) => void
}

function EditAdminModal({ admin, isSelf, onClose, onSaved }: EditAdminModalProps) {
  const [name, setName] = useState(admin.name)
  const [email, setEmail] = useState(admin.email)
  const [password, setPassword] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    if (!name.trim()) return setError("Informe o nome.")
    if (password && password.length < 6) return setError("A nova senha deve ter ao menos 6 caracteres.")

    // Só envia o que mudou.
    const updates: { name?: string; email?: string; password?: string } = {}
    if (name.trim() !== admin.name) updates.name = name.trim()
    if (email.trim().toLowerCase() !== admin.email) updates.email = email.trim()
    if (password) updates.password = password
    if (Object.keys(updates).length === 0) return onClose()

    setSaving(true)
    setError("")
    try {
      const updated = await api.adminUpdateAdmin(admin.id, updates)
      onSaved(updated, Boolean(password))
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar o administrador.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={e => e.target === e.currentTarget && !saving && onClose()}>
      <form onSubmit={handleSubmit} noValidate className="card p-6 max-w-md w-full shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <Avatar name={admin.name} />
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-ink text-xl">Editar administrador</h3>
            <p className="text-sm text-muted truncate">
              desde <span className="num">{formatDate(admin.createdAt)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Fechar"
            className="w-8 h-8 rounded-lg hover:bg-sunken flex items-center justify-center text-muted hover:text-ink transition-colors cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>

        <div>
          <label htmlFor="edit-admin-name" className="label">
            Nome
          </label>
          <input
            id="edit-admin-name"
            value={name}
            onChange={e => {
              setName(e.target.value)
              setError("")
            }}
            className="input"
            maxLength={80}
            autoFocus
          />
        </div>
        <div>
          <label htmlFor="edit-admin-email" className="label">
            E-mail
          </label>
          <input
            id="edit-admin-email"
            type="email"
            value={email}
            onChange={e => {
              setEmail(e.target.value)
              setError("")
            }}
            className="input"
          />
        </div>

        {isSelf ? (
          <p className="text-xs text-muted leading-relaxed">
            Para trocar a sua própria senha, use Configurações → Alterar senha.
          </p>
        ) : (
          <div>
            <label htmlFor="edit-admin-password" className="label">
              Nova senha
            </label>
            <input
              id="edit-admin-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={e => {
                setPassword(e.target.value)
                setError("")
              }}
              placeholder="Deixe em branco para manter a atual"
              className="input"
            />
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-danger bg-danger-soft rounded-lg px-3 py-2.5">
            {error}
          </p>
        )}

        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onClose} disabled={saving} className="btn-secondary flex-1">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary flex-1">
            {saving ? "Salvando..." : "Salvar alterações"}
          </button>
        </div>
      </form>
    </div>
  )
}
