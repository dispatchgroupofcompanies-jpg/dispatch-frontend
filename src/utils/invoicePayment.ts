import type { Invoice } from "../types/invoice";

const PAYMENT_WINDOW_MS = 15 * 24 * 60 * 60 * 1000;

export function isInvoicePaymentOverdue(
  invoice: Pick<Invoice, "createdAt" | "paymentStatus">,
  now: number,
): boolean {
  if ((invoice.paymentStatus || "pending").toLowerCase() !== "pending") return false;
  const createdAt = Date.parse(invoice.createdAt);
  return Number.isFinite(createdAt) && now >= createdAt + PAYMENT_WINDOW_MS;
}
