"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  Maximize2,
  PenTool,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, apiFetchBlob } from "@/lib/api";

interface ContractDetail {
  id: string;
  contractNumber: string;
  title: string;
  clientName: string;
  clientDocType: string;
  clientDocNumber: string;
  clientEmail: string;
  serviceType: string;
  serviceDescription: string;
  amount: number;
  currency: string;
  durationMonths: number;
  status: string;
  clausesJson: Array<{ title: string; body: string }>;
  company: {
    businessName: string;
    ruc: string;
    primaryColor: string;
  };
  signatures: Array<{
    id: string;
    signerName: string;
    signedAt: string;
    evidenceHash: string;
    method: string;
  }>;
}

const SIGNING_INVITE_KEY = "gd_new_contract_signing_invite_v1";

export default function ContractPreviewPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const [contract, setContract] = useState<ContractDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showFullPdf, setShowFullPdf] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [inviteExpiresAt, setInviteExpiresAt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !params?.id) return;
    const storedInvite = window.sessionStorage.getItem(SIGNING_INVITE_KEY);
    if (storedInvite) {
      try {
        const parsed = JSON.parse(storedInvite) as {
          contractId: string;
          signUrl: string;
          expiresAt: string;
        };
        if (parsed.contractId === params.id) {
          setInviteUrl(parsed.signUrl);
          setInviteExpiresAt(parsed.expiresAt);
          window.sessionStorage.removeItem(SIGNING_INVITE_KEY);
        }
      } catch {
        window.sessionStorage.removeItem(SIGNING_INVITE_KEY);
      }
    }

    apiFetch<{ contract: ContractDetail }>(`/contracts/${params.id}`)
      .then((res) => setContract(res.contract))
      .catch(() => setError("No se encontró el contrato o no tienes acceso."));
  }, [isAuthenticated, params?.id]);

  useEffect(() => {
    if (!showFullPdf || !contract) return;

    let cancelled = false;
    let objectUrl: string | null = null;
    setPdfLoading(true);
    setPdfError(null);
    setPdfPreviewUrl(null);

    apiFetchBlob(`/contracts/${contract.id}/pdf`)
      .then((pdf) => {
        objectUrl = URL.createObjectURL(pdf);
        if (cancelled) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        setPdfPreviewUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setPdfError("No se pudo cargar la vista previa del PDF. Inténtalo nuevamente.");
        }
      })
      .finally(() => {
        if (!cancelled) setPdfLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [showFullPdf, contract?.id]);

  const handleCreateInvite = async () => {
    if (!contract) return;
    try {
      const res = await apiFetch<{ signUrl: string; expiresAt: string }>(
        `/contracts/${contract.id}/invite`,
        { method: "POST" }
      );
      setInviteUrl(res.signUrl);
      setInviteExpiresAt(res.expiresAt);
      setCopied(false);
      return res.signUrl;
    } catch {
      setError("No se pudo crear el enlace de firma. Inténtalo nuevamente.");
      return null;
    }
  };

  const getUsableInviteUrl = async () => {
    if (inviteUrl && inviteExpiresAt && new Date(inviteExpiresAt).getTime() > Date.now()) {
      return inviteUrl;
    }
    return handleCreateInvite();
  };

  const handleShareInvite = async () => {
    const url = await getUsableInviteUrl();
    if (!url) return;

    try {
      if (navigator.share) {
        await navigator.share({
          title: "Firma de contrato",
          text: `Hola ${contract?.clientName}, puedes revisar y firmar el contrato desde este enlace. Vence en 15 minutos.`,
          url,
        });
      } else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError("No se pudo compartir el enlace. Puedes copiarlo e intentarlo de nuevo.");
    }
  };

  const handleSignHere = async () => {
    const url = await getUsableInviteUrl();
    if (url) {
      window.location.assign(url);
    }
  };

  const handleDownloadPdf = async () => {
    if (!contract) return;
    try {
      const pdf = await apiFetchBlob(`/contracts/${contract.id}/pdf`);
      const objectUrl = URL.createObjectURL(pdf);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `${contract.contractNumber}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch {
      setError("No se pudo descargar el PDF. Inténtalo nuevamente.");
    }
  };

  const handleDelete = async () => {
    if (!contract) return;
    await apiFetch(`/contracts/${contract.id}`, { method: "DELETE" });
    router.push("/contratos");
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/contratos"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl">
              Vista Previa de Contrato
            </h1>
            <p className="text-xs text-slate-500">{contract?.contractNumber || "Documento"}</p>
          </div>
        </div>
        {contract && (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
            aria-label="Eliminar contrato"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      <AuthGate>
        {error ? (
          <div className="rounded-2xl bg-red-50 p-6 text-center text-sm font-medium text-red-700">
            {error}
          </div>
        ) : !contract ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500">
            Cargando documento...
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 shadow-sm space-y-5">
              <div
                className="rounded-2xl p-4 text-white"
                style={{ backgroundColor: contract.company.primaryColor || "#1D4ED8" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-base font-extrabold">{contract.company.businessName}</p>
                    <p className="text-xs opacity-90">RUC: {contract.company.ruc}</p>
                  </div>
                  <span className="rounded-xl bg-white/20 px-3 py-1 text-xs font-bold">
                    {contract.contractNumber}
                  </span>
                </div>
              </div>

              <div className="text-center">
                <h2 className="text-lg font-extrabold uppercase text-slate-900">
                  {contract.title}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Cliente: {contract.clientName} · {contract.clientDocType} {contract.clientDocNumber}
                </p>
              </div>

              <div className="space-y-3">
                {Array.isArray(contract.clausesJson) &&
                  contract.clausesJson.map((cl, idx) => (
                    <div key={idx} className="rounded-2xl bg-brand-50/50 p-3.5">
                      <p className="text-xs font-extrabold text-brand-800">{cl.title}</p>
                      <p className="mt-1 text-xs sm:text-sm text-slate-700 leading-relaxed">
                        {cl.body}
                      </p>
                    </div>
                  ))}
              </div>

              {contract.signatures.length > 0 && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 space-y-1">
                  <div className="flex items-center gap-2 text-sm font-bold text-emerald-800">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    Firmado electrónicamente por {contract.signatures[0].signerName}
                  </div>
                  <p className="text-xs text-emerald-700">
                    Fecha: {new Date(contract.signatures[0].signedAt).toLocaleString("es-PE")} ·
                    Evidencia: {contract.signatures[0].evidenceHash.slice(0, 18)}...
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowFullPdf(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                <Maximize2 className="h-4 w-4" />
                Vista previa completa del PDF
              </button>
            </div>

            {inviteUrl && (
              <div className="rounded-2xl border border-brand-200 bg-brand-50 p-4 space-y-2">
                <p className="text-xs font-bold text-brand-900">
                  Enlace único de firma para {contract.clientName} (válido 15 minutos
                  {inviteExpiresAt
                    ? `, hasta ${new Date(inviteExpiresAt).toLocaleString("es-PE")}`
                    : ""}
                  ):
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={inviteUrl}
                    className="input-field py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(inviteUrl);
                      setCopied(true);
                    }}
                    className="btn-primary py-2 px-4 text-xs shrink-0"
                  >
                    <Copy className="h-4 w-4" />
                    {copied ? "Copiado" : "Copiar"}
                  </button>
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="btn-primary w-full text-sm"
              >
                <Download className="h-4 w-4" />
                Descargar PDF
              </button>
              <Link
                href={`/contratos/${contract.id}/firmar`}
                className="btn-secondary w-full border-brand-200 text-brand-700 text-sm"
              >
                <PenTool className="h-4 w-4" />
                Firmar como empresa
              </Link>
              <button
                type="button"
                onClick={handleSignHere}
                className="btn-secondary w-full border-brand-200 text-brand-700 text-sm"
              >
                <PenTool className="h-4 w-4" />
                Firmar aquí con cliente
              </button>
              <button
                type="button"
                onClick={handleShareInvite}
                className="btn-secondary w-full text-sm"
              >
                <Share2 className="h-4 w-4" />
                Compartir al teléfono
              </button>
            </div>

            <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Documento privado protegido por autenticación y dispositivo
            </div>
          </div>
        )}
      </AuthGate>

      {/* Fullscreen PDF Modal */}
      {showFullPdf && contract && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/90 p-3 sm:p-6">
          <div className="mb-3 flex items-center justify-between text-white">
            <span className="text-sm font-bold">{contract.contractNumber}.pdf</span>
            <button
              type="button"
              onClick={() => setShowFullPdf(false)}
              className="rounded-xl bg-white/15 p-2 hover:bg-white/25"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="relative flex-1 overflow-hidden rounded-2xl bg-white">
            <iframe
              title="Vista previa PDF"
              src={pdfPreviewUrl || undefined}
              className="h-full w-full"
            />
            {pdfLoading && (
              <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-600">
                Cargando vista previa...
              </div>
            )}
            {pdfError && (
              <div className="absolute inset-0 flex items-center justify-center bg-white p-6 text-center text-sm font-medium text-red-700">
                {pdfError}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirm Delete Dialog */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl space-y-4 text-center">
            <h3 className="text-lg font-extrabold text-slate-900">¿Eliminar contrato?</h3>
            <p className="text-xs text-slate-600">
              Esta acción eliminará el contrato y su archivo PDF de tu biblioteca privada.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="btn-secondary py-2.5 text-sm"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-2xl bg-red-600 py-2.5 text-sm font-bold text-white hover:bg-red-700"
              >
                Sí, eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
