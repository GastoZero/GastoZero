import type { NotificationPrefs, Subscription } from "../types"

export type ReminderKey = "day1" | "day3" | "day7"

/** Opções de antecedência da tela Alertas, da menor para a maior. */
export const REMINDERS: { key: ReminderKey; days: number; label: string }[] = [
  { key: "day1", days: 1, label: "1 dia antes" },
  { key: "day3", days: 3, label: "3 dias antes" },
  { key: "day7", days: 7, label: "7 dias antes" },
]

/** Quantos dias antes da cobrança os alertas aparecem: a maior antecedência ligada (0 = desligados). */
export function alertWindow(prefs: NotificationPrefs): number {
  return REMINDERS.reduce((max, r) => (prefs[r.key] ? Math.max(max, r.days) : max), 0)
}

/** Assinaturas ativas cuja cobrança cai dentro da janela de aviso. */
export function dueAlerts(subscriptions: Subscription[], prefs: NotificationPrefs): Subscription[] {
  const window = alertWindow(prefs)
  if (window === 0) return []
  return subscriptions.filter(s => s.status === "active" && s.daysUntil <= window)
}
