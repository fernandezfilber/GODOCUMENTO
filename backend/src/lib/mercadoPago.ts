import { createHmac, timingSafeEqual } from "crypto";
import { env } from "../config/env";

interface MercadoPagoPreference {
  id: string;
  init_point: string;
  sandbox_init_point?: string;
}

export interface MercadoPagoPayment {
  id: number;
  status: string;
  external_reference: string | null;
  transaction_amount: number;
  currency_id: string;
  transaction_details?: {
    net_received_amount?: number;
  };
}

export function calculatePrice(pricePen: number, billingPeriod: "MONTHLY" | "ANNUAL"): number {
  const amount = billingPeriod === "ANNUAL" ? pricePen * 12 * 0.8 : pricePen;
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function addBillingPeriod(
  start: Date,
  billingPeriod: "MONTHLY" | "ANNUAL"
): Date {
  const end = new Date(start);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + (billingPeriod === "ANNUAL" ? 12 : 1));
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, lastDay));
  return end;
}

export async function createMercadoPagoPreference(input: {
  reference: string;
  planName: string;
  billingPeriod: "MONTHLY" | "ANNUAL";
  amount: number;
  email: string;
}): Promise<MercadoPagoPreference> {
  if (
    !env.MERCADO_PAGO_ACCESS_TOKEN ||
    !env.MERCADO_PAGO_WEBHOOK_SECRET ||
    !env.MERCADO_PAGO_WEBHOOK_URL
  ) {
    throw new Error(
      "Configura el token, la firma y la URL pública del webhook de Mercado Pago."
    );
  }

  const periodLabel = input.billingPeriod === "ANNUAL" ? "anual" : "mensual";
  const response = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.MERCADO_PAGO_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      items: [
        {
          id: input.reference,
          title: `goDocumento ${input.planName} - plan ${periodLabel}`,
          quantity: 1,
          currency_id: "PEN",
          unit_price: input.amount,
        },
      ],
      payer: { email: input.email },
      external_reference: input.reference,
      back_urls: {
        success: `${env.FRONTEND_URL}/planes?payment=success&external_reference=${encodeURIComponent(input.reference)}`,
        pending: `${env.FRONTEND_URL}/planes?payment=pending&external_reference=${encodeURIComponent(input.reference)}`,
        failure: `${env.FRONTEND_URL}/planes?payment=failure&external_reference=${encodeURIComponent(input.reference)}`,
      },
      auto_return: "approved",
      notification_url: env.MERCADO_PAGO_WEBHOOK_URL || undefined,
      metadata: {
        billing_period: input.billingPeriod,
        reference: input.reference,
      },
    }),
  });

  const result = (await response.json().catch(() => ({}))) as Partial<MercadoPagoPreference>;
  const checkoutUrl = env.MERCADO_PAGO_ACCESS_TOKEN.startsWith("TEST-")
    ? result.sandbox_init_point || result.init_point
    : result.init_point;
  if (!response.ok || !result.id || !checkoutUrl) {
    throw new Error("Mercado Pago no pudo crear la sesión de pago.");
  }
  return { id: result.id, init_point: checkoutUrl };
}

export async function fetchMercadoPagoPayment(paymentId: string): Promise<MercadoPagoPayment> {
  if (!env.MERCADO_PAGO_ACCESS_TOKEN) {
    throw new Error("Mercado Pago no está configurado en el servidor.");
  }

  const response = await fetch(
    `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`,
    {
      headers: { Authorization: `Bearer ${env.MERCADO_PAGO_ACCESS_TOKEN}` },
    }
  );
  const result = (await response.json().catch(() => ({}))) as Partial<MercadoPagoPayment>;
  if (
    !response.ok ||
    (typeof result.id !== "number" && typeof result.id !== "string") ||
    typeof result.status !== "string" ||
    typeof result.transaction_amount !== "number" ||
    typeof result.currency_id !== "string"
  ) {
    throw new Error("No se pudo verificar el pago con Mercado Pago.");
  }
  return result as MercadoPagoPayment;
}

export async function findMercadoPagoPaymentByReference(
  externalReference: string
): Promise<MercadoPagoPayment | null> {
  if (!env.MERCADO_PAGO_ACCESS_TOKEN) {
    throw new Error("Mercado Pago no está configurado en el servidor.");
  }

  const searchUrl = new URL("https://api.mercadopago.com/v1/payments/search");
  searchUrl.searchParams.set("external_reference", externalReference);
  searchUrl.searchParams.set("sort", "date_created");
  searchUrl.searchParams.set("criteria", "desc");
  searchUrl.searchParams.set("range", "date_created");
  searchUrl.searchParams.set("begin_date", "NOW-12MONTHS");
  searchUrl.searchParams.set("end_date", "NOW");

  const response = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${env.MERCADO_PAGO_ACCESS_TOKEN}` },
  });
  const result = (await response.json().catch(() => ({}))) as {
    results?: Array<{
      id?: string | number;
      external_reference?: string;
      status?: string;
    }>;
  };
  if (!response.ok) {
    throw new Error("No se pudo buscar el pago en Mercado Pago.");
  }

  const matches = (result.results || []).filter(
    (payment) =>
      (typeof payment.id === "number" || typeof payment.id === "string") &&
      payment.external_reference === externalReference
  );
  const matchingPayment =
    matches.find((payment) => payment.status === "approved") || matches[0];
  if (!matchingPayment?.id) return null;

  return fetchMercadoPagoPayment(String(matchingPayment.id));
}

export function verifyMercadoPagoSignature(input: {
  paymentId: string;
  requestId: string | undefined;
  signature: string | undefined;
}): boolean {
  if (!env.MERCADO_PAGO_WEBHOOK_SECRET || !input.requestId || !input.signature) {
    return false;
  }

  const parts = Object.fromEntries(
    input.signature.split(",").map((part) => {
      const separator = part.indexOf("=");
      return separator < 0
        ? [part.trim(), ""]
        : [part.slice(0, separator).trim(), part.slice(separator + 1).trim()];
    })
  );
  const timestamp = parts.ts;
  const suppliedDigest = parts.v1;
  if (!timestamp || !suppliedDigest || !/^[a-fA-F0-9]{64}$/.test(suppliedDigest)) {
    return false;
  }

  const manifest = `id:${input.paymentId.toLowerCase()};request-id:${input.requestId};ts:${timestamp};`;
  const expectedDigest = createHmac("sha256", env.MERCADO_PAGO_WEBHOOK_SECRET)
    .update(manifest)
    .digest();
  const receivedDigest = Buffer.from(suppliedDigest, "hex");
  return (
    receivedDigest.length === expectedDigest.length &&
    timingSafeEqual(receivedDigest, expectedDigest)
  );
}
