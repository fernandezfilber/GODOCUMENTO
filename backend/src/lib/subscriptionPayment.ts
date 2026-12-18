import { MercadoPagoPayment } from "./mercadoPago";

export function isEligibleApprovedPayment(
  providerPayment: MercadoPagoPayment,
  localPayment: { amount: number; status: string }
): boolean {
  return (
    providerPayment.status === "approved" &&
    providerPayment.currency_id === "PEN" &&
    Math.abs(providerPayment.transaction_amount - localPayment.amount) < 0.01 &&
    (localPayment.status === "PENDING" || localPayment.status === "REJECTED")
  );
}
