import type {
  AccountSummary,
  AdminStats,
  AdminUser,
  BillingCycle,
  CatalogService,
  CurrencyCode,
  ExchangeRates,
  NotificationPrefs,
  StoredSubscription,
  UserRole,
} from "../types"

export interface AuthUser {
  id: string
  name: string
  email: string
  role: UserRole
  notifications: NotificationPrefs
  currency: CurrencyCode
}

export interface AuthResponse {
  token: string
  user: AuthUser
}

export type SubscriptionInput = Omit<StoredSubscription, "id">

const TOKEN_KEY = "gastozero:token"

/** Erro da API com o status HTTP (401 indica sessão inválida/expirada). */
export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/** "Lembrar de mim" marcado → localStorage; desmarcado → sessionStorage (some ao fechar o navegador). */
export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string, remember = true) {
  clearToken()
  try {
    ;(remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token)
  } catch {
    /* storage indisponível */
  }
}

export function clearToken() {
  try {
    localStorage.removeItem(TOKEN_KEY)
    sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    /* storage indisponível */
  }
}

let onUnauthorized: (() => void) | null = null

/** Chamado quando uma requisição autenticada recebe 401 (token expirado ou inválido). */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = getToken()
  const headers: Record<string, string> = {}
  if (body !== undefined) headers["Content-Type"] = "application/json"
  if (token) headers.Authorization = `Bearer ${token}`

  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError("Sem conexão com o servidor.", 0)
  }

  const data = res.status === 204 ? null : await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized?.()
    const fallback =
      res.status >= 500 ? "Servidor indisponível. Tente novamente em instantes." : "Não foi possível completar a solicitação."
    throw new ApiError(data?.error || fallback, res.status)
  }
  return data as T
}

export function login(email: string, password: string) {
  return request<AuthResponse>("POST", "/auth/login", { email, password })
}

export function register(name: string, email: string, password: string) {
  return request<AuthResponse>("POST", "/auth/register", { name, email, password })
}

export function fetchMe() {
  return request<{ user: AuthUser }>("GET", "/auth/me")
}

export function updateMe(updates: Partial<Pick<AuthUser, "name" | "email" | "notifications" | "currency">>) {
  return request<{ user: AuthUser }>("PATCH", "/me", updates)
}

export function changePassword(currentPassword: string, newPassword: string) {
  return request<null>("POST", "/me/password", { currentPassword, newPassword })
}

export function listSubscriptions() {
  return request<StoredSubscription[]>("GET", "/subscriptions")
}

export function createSubscription(sub: SubscriptionInput) {
  return request<StoredSubscription>("POST", "/subscriptions", sub)
}

export function updateSubscription(id: string, updates: Partial<SubscriptionInput>) {
  return request<StoredSubscription>("PATCH", `/subscriptions/${id}`, updates)
}

export function deleteSubscription(id: string) {
  return request<null>("DELETE", `/subscriptions/${id}`)
}

export function listCatalog() {
  return request<CatalogService[]>("GET", "/catalog")
}

/** `updatedAt` é null quando o servidor não conseguiu buscar a cotação e usou valores de referência. */
export function fetchRates() {
  return request<{ base: "BRL"; rates: ExchangeRates; updatedAt: string | null }>("GET", "/rates")
}

// Administração

export function adminListUsers() {
  return request<AdminUser[]>("GET", "/admin/users")
}

export function adminCreateUser(data: { name: string; email: string; password: string }) {
  return request<AdminUser>("POST", "/admin/users", data)
}

export function adminUserSubscriptions(userId: string) {
  return request<StoredSubscription[]>("GET", `/admin/users/${userId}/subscriptions`)
}

export function adminUpdateUser(userId: string, updates: { name?: string; email?: string }) {
  return request<AccountSummary>("PATCH", `/admin/users/${userId}`, updates)
}

export function adminDeleteUser(userId: string) {
  return request<null>("DELETE", `/admin/users/${userId}`)
}

export function adminUpdateUserSubscription(userId: string, subId: string, updates: Partial<SubscriptionInput>) {
  return request<StoredSubscription>("PATCH", `/admin/users/${userId}/subscriptions/${subId}`, updates)
}

export function adminDeleteUserSubscription(userId: string, subId: string) {
  return request<null>("DELETE", `/admin/users/${userId}/subscriptions/${subId}`)
}

export function adminStats() {
  return request<AdminStats>("GET", "/admin/stats")
}

export function adminListAdmins() {
  return request<AccountSummary[]>("GET", "/admin/admins")
}

export function adminCreateAdmin(data: { name: string; email: string; password: string }) {
  return request<AccountSummary>("POST", "/admin/admins", data)
}

export function adminCreateCatalogService(data: Omit<CatalogService, "id">) {
  return request<CatalogService>("POST", "/admin/catalog", data)
}

/** `password` vazio ou ausente mantém a senha atual. */
export function adminUpdateAdmin(adminId: string, updates: { name?: string; email?: string; password?: string }) {
  return request<AccountSummary>("PATCH", `/admin/admins/${adminId}`, updates)
}

export function adminUpdateCatalogPrice(
  serviceId: number,
  data: {
    label: string
    cycle: BillingCycle
    price: number
  }
) {
  return request<CatalogService>(
    "PATCH",
    `/admin/catalog/${serviceId}/price`,
    data
  )
}

