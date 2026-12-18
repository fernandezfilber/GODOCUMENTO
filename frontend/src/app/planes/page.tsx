"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Crown } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ApiError, apiFetch } from "@/lib/api";

interface PlanCatalogItem {
  id: string;
  code: string;
  name: string;
  pricePen: number;
  annualPricePen: number;
  maxContractsPerMonth: number;
  maxConversionsPerMonth: number;
  maxStorageBytes: number;
  hasWatermark: boolean;
  customBranding: boolean;
  isPopular: boolean;
}

interface UserPlanPayment {
  status: "PENDING" | "APPROVED" | "REJECTED" | "REFUNDED";
  plan: { name: string };
  billingPeriod: "MONTHLY" | "ANNUAL";
}

const PENDING_PAYMENT_REFERENCE_KEY = "gd_pending_mp_payment_reference";

const FALLBACK_PLANS: PlanCatalogItem[] = [
  {
    id: "1",
    code: "FREE",
    name: "Gratis",
    pricePen: 0,
    annualPricePen: 0,
    maxContractsPerMonth: 2,
    maxConversionsPerMonth: 3,
    maxStorageBytes: 0,
    hasWatermark: true,
    customBranding: false,
    isPopular: false,
  },
  {
    id: "2",
    code: "PERSONAL",
    name: "Personal",
    pricePen: 4.9,
    annualPricePen: 47.04,
    maxContractsPerMonth: 30,
    maxConversionsPerMonth: 50,
    maxStorageBytes: 2 * 1024 * 1024 * 1024,
    hasWatermark: false,
    customBranding: false,
    isPopular: false,
  },
  {
    id: "3",
    code: "PRO",
    name: "Profesional",
    pricePen: 9.9,
    annualPricePen: 95.04,
    maxContractsPerMonth: 150,
    maxConversionsPerMonth: 200,
    maxStorageBytes: 10 * 1024 * 1024 * 1024,
    hasWatermark: false,
    customBranding: true,
    isPopular: true,
  },
  {
    id: "4",
    code: "ENTERPRISE",
    name: "Empresa",
    pricePen: 19.9,
    annualPricePen: 191.04,
    maxContractsPerMonth: 1000,
    maxConversionsPerMonth: 1000,
    maxStorageBytes: 50 * 1024 * 1024 * 1024,
    hasWatermark: false,
    customBranding: true,
    isPopular: false,
  },
];

export default function PlansPage() {
  const router = useRouter();
  const {
    plan: activePlan,
    contractPlan,
    companyRole,
    isAuthenticated,
    isLoading,
    refreshSession,
    user,
  } = useAuth();
  const [plans, setPlans] = useState<PlanCatalogItem[]>(FALLBACK_PLANS);
  const [billingPeriod, setBillingPeriod] = useState<"MONTHLY" | "ANNUAL">("MONTHLY");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [paymentOperationId, setPaymentOperationId] = useState("");

  useEffect(() => {
    let active = true;
    apiFetch<{ plans: PlanCatalogItem[] }>("/plans")
      .then((res) => {
        if (active && res.plans.length > 0) setPlans(res.plans);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiError
              ? err.message
              : "No se pudieron cargar los planes. Se muestran precios de referencia."
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkoutResult = params.get("payment");
    const reference =
      params.get("external_reference") ||
      window.sessionStorage.getItem(PENDING_PAYMENT_REFERENCE_KEY);
    const paymentId = params.get("payment_id") || params.get("collection_id");

    if (checkoutResult === "failure" && !reference) {
      setMessage(
        "Mercado Pago indicó que el pago no se completó. Si ves un cargo en tu cuenta, verifica el pago antes de intentar pagar otra vez."
      );
      return;
    }
    if (checkoutResult !== "success" && checkoutResult !== "pending" && !reference) return;
    if (isLoading) return;
    if (!reference || !isAuthenticated) {
      setMessage("Pago recibido. Inicia sesión para consultar la activación del plan.");
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const checkPayment = async () => {
      try {
        await apiFetch(`/plans/payments/${encodeURIComponent(reference)}/confirm`, {
          method: "POST",
          body: JSON.stringify(paymentId ? { paymentId } : {}),
        });
        const result = await apiFetch<{ payment: UserPlanPayment }>(
          `/plans/payments/${encodeURIComponent(reference)}`
        );
        if (cancelled) return;
        if (result.payment.status === "APPROVED") {
          setMessage(
            `${result.payment.plan.name} ${
              result.payment.billingPeriod === "ANNUAL" ? "anual" : "mensual"
            } activado correctamente.`
          );
          window.sessionStorage.removeItem(PENDING_PAYMENT_REFERENCE_KEY);
          await refreshSession();
          return;
        }
        if (result.payment.status === "REJECTED") {
          window.sessionStorage.removeItem(PENDING_PAYMENT_REFERENCE_KEY);
          setMessage("El pago fue rechazado. No se activó ningún plan.");
          return;
        }
        attempts += 1;
        setMessage("Verificando el pago con Mercado Pago; el plan se activará al confirmarse...");
        if (attempts < 30) timer = setTimeout(checkPayment, 2000);
        else setMessage("El pago todavía no aparece confirmado. Puedes recargar esta página para volver a verificarlo; no vuelvas a pagar.");
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError ? err.message : "No se pudo consultar el estado del pago."
          );
        }
      }
    };
    void checkPayment();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [isAuthenticated, isLoading, refreshSession]);

  const handleSelectPlan = async (planCode: string) => {
    if (companyRole === "MEMBER") {
      setMessage("El plan del equipo lo administra el propietario de la empresa.");
      return;
    }
    if (!isAuthenticated) {
      router.push("/login");
      return;
    }
    setSwitching(planCode);
    setMessage(null);
    setError(null);
    try {
      if (planCode === "FREE") {
        await apiFetch("/plans/select", {
          method: "POST",
          body: JSON.stringify({ planCode }),
        });
        await refreshSession();
        setMessage("Plan Gratis activado.");
        return;
      }

      const checkout = await apiFetch<{ checkoutUrl: string; reference: string }>(
        "/plans/checkout",
        {
        method: "POST",
        body: JSON.stringify({ planCode, billingPeriod }),
        }
      );
      window.sessionStorage.setItem(PENDING_PAYMENT_REFERENCE_KEY, checkout.reference);
      window.location.assign(checkout.checkoutUrl);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo iniciar el pago.");
    } finally {
      setSwitching(null);
    }
  };

  const handleVerifyRecentPayment = async () => {
    if (!isAuthenticated || verifyingPayment) return;
    setVerifyingPayment(true);
    setError(null);
    try {
      const result = await apiFetch<{
        payments: Array<{
          status: string | null;
          providerFound: boolean;
          providerStatus?: string;
          providerAmount?: number;
          providerCurrency?: string;
        }>;
      }>(
        "/plans/payments/reconcile-pending",
        { method: "POST", body: JSON.stringify({}) }
      );
      await refreshSession();
      if (result.payments.some((payment) => payment.status === "APPROVED")) {
        setMessage("Pago confirmado y plan actualizado correctamente.");
      } else {
        const providerPayment = result.payments.find((payment) => payment.providerFound);
        if (!providerPayment) {
          setMessage(
            "No encontramos el pago en la cuenta de Mercado Pago vinculada a esta app. Revisa que el Access Token de producción pertenezca a la misma cuenta receptora del cobro."
          );
        } else if (
          providerPayment.providerStatus === "approved" &&
          providerPayment.status === "REJECTED"
        ) {
          setMessage(
            `Mercado Pago reporta S/ ${providerPayment.providerAmount?.toFixed(2)} ${providerPayment.providerCurrency}, pero los datos no coinciden con la compra. No pagues otra vez; contacta soporte para revisar este pago.`
          );
        } else {
          setMessage(
            `Mercado Pago reporta el estado "${providerPayment.providerStatus}". El plan solo se activa cuando el pago esté aprobado.`
          );
        }
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "No se pudo verificar el pago. Inténtalo nuevamente."
      );
    } finally {
      setVerifyingPayment(false);
    }
  };

  const handleVerifyPaymentOperation = async () => {
    const paymentId = paymentOperationId.trim();
    if (!/^\d{1,30}$/.test(paymentId)) {
      setError("Ingresa el número de operación numérico que aparece en Mercado Pago.");
      return;
    }

    setVerifyingPayment(true);
    setError(null);
    try {
      const result = await apiFetch<{
        status: string | null;
        providerStatus: string;
        amount: number;
        expectedAmount: number;
        netReceivedAmount?: number;
        currency: string;
      }>("/plans/payments/confirm-by-id", {
        method: "POST",
        body: JSON.stringify({ paymentId }),
      });

      if (result.status === "APPROVED") {
        setMessage("Pago aprobado y plan actualizado correctamente.");
        window.sessionStorage.removeItem(PENDING_PAYMENT_REFERENCE_KEY);
        await refreshSession();
      } else if (result.providerStatus === "approved" && result.status === "REJECTED") {
        setMessage(
          `Mercado Pago confirma un cobro de S/ ${result.amount.toFixed(2)} ${result.currency}${
            result.netReceivedAmount !== undefined
              ? ` (S/ ${result.netReceivedAmount.toFixed(2)} netos después de comisión)`
              : ""
          }, pero no coincide con el importe bruto registrado (${result.expectedAmount.toFixed(2)} PEN). No se modificó el plan; contacta soporte.`
        );
      } else {
        setMessage(
          `Mercado Pago reporta el pago como "${result.providerStatus}". El plan se activa cuando el pago esté aprobado.`
        );
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "No se pudo verificar el número de operación."
      );
    } finally {
      setVerifyingPayment(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Planes Premium</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Amplía contratos, conversiones y almacenamiento con pagos seguros mediante Mercado Pago.
          Los periodos son prepagados y no se renuevan automáticamente.
        </p>
      </div>

      {message && (
        <div className="rounded-2xl bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-800" role="status">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">
          {error}
        </div>
      )}
      {isAuthenticated && companyRole !== "MEMBER" && activePlan?.code === "FREE" && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={handleVerifyRecentPayment}
            disabled={verifyingPayment}
            className="btn-secondary w-full sm:w-auto"
          >
            {verifyingPayment ? "Verificando pago..." : "Ya pagué · Verificar mi pago"}
          </button>
          <div className="flex flex-col gap-2 sm:max-w-xl sm:flex-row">
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={paymentOperationId}
              onChange={(event) => setPaymentOperationId(event.target.value)}
              placeholder="Número de operación de Mercado Pago"
              aria-label="Número de operación de Mercado Pago"
              className="input-field"
            />
            <button
              type="button"
              onClick={handleVerifyPaymentOperation}
              disabled={verifyingPayment || !paymentOperationId.trim()}
              className="btn-secondary shrink-0"
            >
              Verificar operación
            </button>
          </div>
          <p className="text-xs text-slate-500">
            Usa el número de operación de la actividad aprobada. El plan solo se actualizará si el
            servidor confirma el pago con Mercado Pago y coincide con tu compra.
          </p>
        </div>
      )}
      {isAuthenticated && companyRole === "MEMBER" && (
        <div className="rounded-2xl bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-800">
          Perteneces a un equipo Empresa. El propietario administra el plan y los pagos.
        </div>
      )}

      <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:flex-row sm:justify-between">
        <span className="text-sm font-bold text-slate-800">Elige tu periodo</span>
        <div className="grid w-full grid-cols-2 rounded-xl bg-slate-100 p-1 sm:w-auto">
          <button
            type="button"
            onClick={() => setBillingPeriod("MONTHLY")}
            className={`rounded-lg px-4 py-2 text-xs font-bold ${
              billingPeriod === "MONTHLY" ? "bg-white text-brand-700 shadow-sm" : "text-slate-600"
            }`}
          >
            Mensual
          </button>
          <button
            type="button"
            onClick={() => setBillingPeriod("ANNUAL")}
            className={`rounded-lg px-4 py-2 text-xs font-bold ${
              billingPeriod === "ANNUAL" ? "bg-white text-brand-700 shadow-sm" : "text-slate-600"
            }`}
          >
            Anual · 20% menos
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((p) => {
          const currentPlanCode =
            companyRole === "MEMBER" ? contractPlan?.code : activePlan?.code;
          const isCurrent = currentPlanCode === p.code;
          const storageLabel =
            p.maxStorageBytes === 0
              ? "Sin almacenamiento"
              : p.maxStorageBytes >= 1024 * 1024 * 1024
              ? `${Math.round(p.maxStorageBytes / (1024 * 1024 * 1024))} GB`
              : `${Math.round(p.maxStorageBytes / (1024 * 1024))} MB`;
          const selectedPrice = billingPeriod === "ANNUAL" ? p.annualPricePen : p.pricePen;
          const priceSuffix = billingPeriod === "ANNUAL" ? "/ año" : "/ mes";

          return (
            <div
              key={p.code}
              className={`relative flex flex-col justify-between rounded-3xl border bg-white p-5 shadow-sm ${
                p.isPopular ? "border-amber-400 ring-2 ring-amber-100" : "border-slate-200"
              }`}
            >
              {p.isPopular && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-amber-400 px-3 py-0.5 text-[11px] font-extrabold text-slate-900">
                  <Crown className="h-3 w-3" /> Más Popular
                </span>
              )}

              <div className="space-y-4">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">{p.name}</h2>
                  <p className="mt-2 text-2xl font-extrabold text-brand-700">
                    S/ {selectedPrice.toFixed(2)}
                    <span className="text-xs font-medium text-slate-500"> {priceSuffix}</span>
                  </p>
                  {billingPeriod === "ANNUAL" && p.pricePen > 0 && (
                    <p className="text-xs text-slate-500">Cobro anual con 20% de descuento</p>
                  )}
                  {p.code === "FREE" && (
                    <p className="text-xs text-slate-500">
                      Sin biblioteca: las conversiones se descargan durante 24 horas.
                    </p>
                  )}
                  {p.code === "ENTERPRISE" && (
                    <p className="text-xs font-semibold text-brand-700">
                      Equipo ilimitado con empresa y contratos compartidos.
                    </p>
                  )}
                </div>

                <ul className="space-y-2 text-xs text-slate-700">
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600" />
                    {p.maxContractsPerMonth} contratos/mes
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600" />
                    {p.maxConversionsPerMonth} conversiones/mes
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600" />
                    {storageLabel} almacenamiento
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600" />
                    {p.hasWatermark ? "Con marca de agua" : "Sin marca de agua"}
                  </li>
                </ul>
              </div>

              <button
                type="button"
                disabled={companyRole === "MEMBER" || isCurrent || switching === p.code}
                onClick={() => handleSelectPlan(p.code)}
                className={`mt-5 w-full rounded-2xl py-3 text-sm font-bold transition ${
                  isCurrent
                    ? "cursor-default bg-emerald-50 text-emerald-700"
                    : p.isPopular
                    ? "bg-brand-700 text-white hover:bg-brand-800"
                    : "border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100"
                }`}
              >
                {isCurrent
                  ? "Plan actual"
                  : switching === p.code
                  ? "Conectando..."
                  : p.code === "FREE"
                  ? "Usar plan gratis"
                  : `Pagar con Mercado Pago`}
              </button>
            </div>
          );
        })}
      </div>

      {user?.role === "ADMIN" && (
        <Link
          href="/administracion"
          className="inline-flex rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-brand-700 hover:bg-brand-50"
        >
          Administrar usuarios y suscripciones
        </Link>
      )}
    </div>
  );
}
