import Stripe from "stripe";
import { decryptSecret } from "./crypto";
import { formatMoney, berlinDayString, berlinStartOfMonth } from "./format";
import { now, type ProjectRow, type ProjectSecretRow } from "./db";
import type { NotifyKey } from "./settings";

/** Seitenlimits, damit riesige Konten den Sync nicht sprengen. */
const MAX_ITEMS = 3000;

export function stripeClientForKey(key: string): Stripe {
  return new Stripe(key, {
    timeout: 30_000,
    maxNetworkRetries: 2,
  });
}

export function stripeClientForProject(project: ProjectSecretRow): Stripe {
  return stripeClientForKey(decryptSecret(project.stripe_key_enc));
}

/** Validiert den Key live und liefert Label + Modus. Wirft bei ungültigem Key. */
export async function validateStripeKey(
  key: string
): Promise<{ label: string; livemode: boolean }> {
  const stripe = stripeClientForKey(key);
  const balance = await stripe.balance.retrieve(); // schlägt bei ungültigem Key fehl
  let label = "";
  try {
    const account = await stripe.accounts.retrieve();
    label =
      account.business_profile?.name ||
      account.settings?.dashboard?.display_name ||
      account.email ||
      "";
  } catch {
    // Restricted Keys dürfen das Konto oft nicht lesen — kein Problem.
  }
  return { label, livemode: balance.livemode };
}

// ---- Ereignisse -----------------------------------------------------------

export const NOTABLE_EVENT_TYPES = [
  "charge.succeeded",
  "charge.captured",
  "charge.refunded",
  "customer.created",
  "customer.subscription.created",
  "customer.subscription.deleted",
  "invoice.payment_failed",
] as const;

/** Ereignistyp → Benachrichtigungs-Schalter (für nachgelagerte Pushes aus der DB). */
export const TYPE_TO_NOTIFY: Record<string, NotifyKey> = {
  "charge.succeeded": "payment",
  "charge.captured": "payment",
  "charge.refunded": "refund",
  "customer.created": "new_customer",
  "customer.subscription.created": "new_subscription",
  "customer.subscription.deleted": "canceled_subscription",
  "invoice.payment_failed": "failed_payment",
};

export interface DescribedEvent {
  notifyKey: NotifyKey;
  emoji: string;
  title: string;
  detail: string;
  amount: number | null;
  currency: string | null;
}

function customerLabel(obj: {
  billing_details?: { email?: string | null; name?: string | null } | null;
  receipt_email?: string | null;
  customer_email?: string | null;
  email?: string | null;
  name?: string | null;
}): string {
  return (
    obj.billing_details?.email ||
    obj.billing_details?.name ||
    obj.customer_email ||
    obj.receipt_email ||
    obj.email ||
    obj.name ||
    ""
  );
}

/** Baut deutsche Beschreibung + Betrag für ein Stripe-Event. null = uninteressant. */
export function describeEvent(ev: Stripe.Event): DescribedEvent | null {
  switch (ev.type) {
    case "charge.succeeded":
    case "charge.captured": {
      const c = ev.data.object as Stripe.Charge;
      // Auth-only-Charges (separate capture) zählen erst beim charge.captured-Event
      if (ev.type === "charge.succeeded" && c.captured === false) return null;
      return {
        notifyKey: "payment",
        emoji: "💰",
        title: "Neue Zahlung",
        // Betrag · Stripe-Beschreibung (Produkt) · Kunde
        detail: [formatMoney(c.amount, c.currency), c.description, customerLabel(c)]
          .filter(Boolean)
          .join(" · "),
        amount: c.amount,
        currency: c.currency,
      };
    }
    case "charge.refunded": {
      const c = ev.data.object as Stripe.Charge;
      // Betrag DIESER Rückerstattung, nicht der kumulative amount_refunded
      const prev = (ev.data.previous_attributes as { amount_refunded?: number } | undefined)
        ?.amount_refunded;
      const delta =
        typeof prev === "number" && prev < c.amount_refunded
          ? c.amount_refunded - prev
          : c.amount_refunded;
      return {
        notifyKey: "refund",
        emoji: "↩️",
        title: "Rückerstattung",
        detail: [formatMoney(delta, c.currency), c.description, customerLabel(c)]
          .filter(Boolean)
          .join(" · "),
        amount: delta,
        currency: c.currency,
      };
    }
    case "customer.created": {
      const c = ev.data.object as Stripe.Customer;
      return {
        notifyKey: "new_customer",
        emoji: "👤",
        title: "Neuer Kunde",
        detail: c.email || c.name || c.id,
        amount: null,
        currency: null,
      };
    }
    case "customer.subscription.created": {
      const s = ev.data.object as Stripe.Subscription;
      const item = s.items?.data?.[0];
      const price = item?.price;
      const amountStr =
        price?.unit_amount != null
          ? `${formatMoney(price.unit_amount * (item?.quantity ?? 1), price.currency)}/${
              price.recurring?.interval === "year" ? "Jahr" : "Monat"
            }`
          : "";
      return {
        notifyKey: "new_subscription",
        emoji: "🎉",
        title: "Neues Abo",
        detail: [price?.nickname, amountStr].filter(Boolean).join(" · ") || s.id,
        amount: price?.unit_amount != null ? price.unit_amount * (item?.quantity ?? 1) : null,
        currency: price?.currency ?? null,
      };
    }
    case "customer.subscription.deleted": {
      const s = ev.data.object as Stripe.Subscription;
      const item = s.items?.data?.[0];
      const price = item?.price;
      return {
        notifyKey: "canceled_subscription",
        emoji: "😔",
        title: "Abo gekündigt",
        detail:
          [
            price?.nickname,
            price?.unit_amount != null ? formatMoney(price.unit_amount, price.currency) : "",
          ]
            .filter(Boolean)
            .join(" · ") || s.id,
        amount: null,
        currency: price?.currency ?? null,
      };
    }
    case "invoice.payment_failed": {
      const inv = ev.data.object as Stripe.Invoice;
      return {
        notifyKey: "failed_payment",
        emoji: "⚠️",
        title: "Zahlung fehlgeschlagen",
        detail: [
          formatMoney(inv.amount_due, inv.currency),
          inv.description,
          inv.customer_email,
        ]
          .filter(Boolean)
          .join(" · "),
        amount: inv.amount_due,
        currency: inv.currency,
      };
    }
    default:
      return null;
  }
}

// ---- Kennzahlen -----------------------------------------------------------

export interface ProjectMetrics {
  /** Primärwährung (häufigste), z. B. "eur" — null wenn keine Daten. */
  currency: string | null;
  revenueToday: number;
  revenueMonth: number;
  revenueMonthByCurrency: Record<string, number>;
  /** Tag (YYYY-MM-DD, Europe/Berlin) → Währung → Betrag in Minor Units. */
  dailyRevenue: Record<string, Record<string, number>>;
  mrr: number | null;
  mrrByCurrency: Record<string, number>;
  activeSubscriptions: number;
  trialingSubscriptions: number;
  newCustomersMonth: number;
  balanceAvailable: Record<string, number>;
  balancePending: Record<string, number>;
  /** Kennzahlen, die wegen Seitenlimits abgeschnitten wurden. */
  truncated: string[];
  computedAt: number;
}

function monthlyFactor(interval: string, intervalCount: number): number {
  const ic = Math.max(1, intervalCount || 1);
  switch (interval) {
    case "month":
      return 1 / ic;
    case "year":
      return 1 / (12 * ic);
    case "week":
      return 4.348 / ic;
    case "day":
      return 30.44 / ic;
    default:
      return 0;
  }
}

/** Berechnet alle Kennzahlen eines Kontos (mehrere Stripe-Requests). */
export async function computeMetrics(stripe: Stripe): Promise<ProjectMetrics> {
  const nowSec = now();
  const truncated: string[] = [];
  const monthStart = berlinStartOfMonth(nowSec);
  const windowStart = Math.min(monthStart, nowSec - 31 * 86400);
  const today = berlinDayString(nowSec);
  const monthPrefix = today.slice(0, 7); // YYYY-MM

  // Umsatz: erfolgreiche Charges der letzten ~31 Tage, minus Refunds
  const dailyRevenue: Record<string, Record<string, number>> = {};
  const revenueMonthByCurrency: Record<string, number> = {};
  let revenueToday = 0;
  {
    let count = 0;
    for await (const charge of stripe.charges.list({
      limit: 100,
      created: { gte: windowStart },
    })) {
      if (++count > MAX_ITEMS) {
        truncated.push("revenue");
        break;
      }
      if (!charge.paid || charge.status !== "succeeded" || !charge.captured) continue;
      const net = charge.amount - (charge.amount_refunded ?? 0);
      if (net <= 0) continue;
      const day = berlinDayString(charge.created);
      const cur = charge.currency;
      dailyRevenue[day] = dailyRevenue[day] ?? {};
      dailyRevenue[day][cur] = (dailyRevenue[day][cur] ?? 0) + net;
      if (day.startsWith(monthPrefix)) {
        revenueMonthByCurrency[cur] = (revenueMonthByCurrency[cur] ?? 0) + net;
      }
    }
  }

  // Abos + MRR
  const mrrByCurrency: Record<string, number> = {};
  let activeSubscriptions = 0;
  let trialingSubscriptions = 0;
  {
    let count = 0;
    for await (const sub of stripe.subscriptions.list({ limit: 100, status: "active" })) {
      if (++count > MAX_ITEMS) {
        truncated.push("mrr");
        break;
      }
      activeSubscriptions++;
      for (const item of sub.items.data) {
        const price = item.price;
        // Metered/usage-basierte und tiered Preise (unit_amount null) sind nicht
        // vorhersagbar — auslassen und den MRR als unvollständig markieren.
        if (
          price?.unit_amount == null ||
          !price.recurring ||
          price.recurring.usage_type === "metered"
        ) {
          if (price?.recurring && !truncated.includes("mrr_estimate")) {
            truncated.push("mrr_estimate");
          }
          continue;
        }
        const monthly =
          price.unit_amount *
          (item.quantity ?? 1) *
          monthlyFactor(price.recurring.interval, price.recurring.interval_count);
        mrrByCurrency[price.currency] = (mrrByCurrency[price.currency] ?? 0) + monthly;
      }
    }
    let tCount = 0;
    for await (const _sub of stripe.subscriptions.list({ limit: 100, status: "trialing" })) {
      if (++tCount > MAX_ITEMS) {
        truncated.push("trialing");
        break;
      }
      trialingSubscriptions++;
    }
  }

  // Neue Kunden im laufenden Monat
  let newCustomersMonth = 0;
  {
    let count = 0;
    for await (const _c of stripe.customers.list({
      limit: 100,
      created: { gte: monthStart },
    })) {
      if (++count > MAX_ITEMS) {
        truncated.push("customers");
        break;
      }
      newCustomersMonth++;
    }
  }

  // Guthaben
  const balanceAvailable: Record<string, number> = {};
  const balancePending: Record<string, number> = {};
  {
    const balance = await stripe.balance.retrieve();
    for (const b of balance.available) {
      balanceAvailable[b.currency] = (balanceAvailable[b.currency] ?? 0) + b.amount;
    }
    for (const b of balance.pending) {
      balancePending[b.currency] = (balancePending[b.currency] ?? 0) + b.amount;
    }
  }

  // Primärwährung bestimmen: meiste Monats-Umsätze, sonst MRR, sonst Guthaben
  const pick = (rec: Record<string, number>): string | null => {
    const entries = Object.entries(rec);
    if (entries.length === 0) return null;
    entries.sort((a, b) => b[1] - a[1]);
    return entries[0][0];
  };
  const currency =
    pick(revenueMonthByCurrency) ?? pick(mrrByCurrency) ?? pick(balanceAvailable);

  for (const [day, byCur] of Object.entries(dailyRevenue)) {
    if (day === today && currency) revenueToday = byCur[currency] ?? 0;
  }

  return {
    currency,
    revenueToday,
    revenueMonth: currency ? revenueMonthByCurrency[currency] ?? 0 : 0,
    revenueMonthByCurrency,
    dailyRevenue,
    mrr: currency && mrrByCurrency[currency] != null ? Math.round(mrrByCurrency[currency]) : null,
    mrrByCurrency,
    activeSubscriptions,
    trialingSubscriptions,
    newCustomersMonth,
    balanceAvailable,
    balancePending,
    truncated,
    computedAt: nowSec,
  };
}

export function parseMetrics(project: ProjectRow): ProjectMetrics | null {
  if (!project.metrics_json) return null;
  try {
    return JSON.parse(project.metrics_json) as ProjectMetrics;
  } catch {
    return null;
  }
}
