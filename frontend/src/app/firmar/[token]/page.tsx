"use client";

import React, { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, Eraser, Info, PenTool, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/AppShell";
import { apiFetch, ApiError } from "@/lib/api";
import { canvasHasSignature } from "@/lib/signature";

interface InviteContract {
  id: string;
  contractNumber: string;
  title: string;
  clientName: string;
  amount: number;
  currency: string;
  durationMonths: number;
  clausesJson: Array<{ title: string; body: string }>;
  company: {
    businessName: string;
    ruc: string;
    primaryColor: string;
  };
}

export default function ExternalSigningPage() {
  const params = useParams<{ token: string }>();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const [contract, setContract] = useState<InviteContract | null>(null);
  const [inviteExpiresAt, setInviteExpiresAt] = useState<string | null>(null);
  const [signerName, setSignerName] = useState("");
  const [signerDoc, setSignerDoc] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [doneEvidence, setDoneEvidence] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!params?.token) return;
    apiFetch<{ invite: { signerName: string; expiresAt: string }; contract: InviteContract }>(
      `/contracts/invite/${params.token}`
    )
      .then((res) => {
        setContract(res.contract);
        setSignerName(res.invite.signerName);
        setInviteExpiresAt(res.invite.expiresAt);
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : "Enlace inválido o expirado.");
      });
  }, [params?.token]);

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#0F172A";
    setIsDrawing(true);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;
    const rect = canvasRef.current.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const handleSubmit = async () => {
    if (!signerName.trim()) {
      setError("Ingresa tu nombre completo.");
      return;
    }
    if (!canvasRef.current || !canvasHasSignature(canvasRef.current)) {
      setError("Dibuja tu firma antes de continuar.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const img = canvasRef.current?.toDataURL("image/png");
      const res = await apiFetch<{ evidenceHash: string }>(
        `/contracts/invite/${params.token}/sign`,
        {
          method: "POST",
          body: JSON.stringify({
            signerName,
            signerDoc: signerDoc || undefined,
            method: "DRAW",
            signatureImageData: img,
          }),
        }
      );
      setDoneEvidence(res.evidenceHash);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar la firma.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5 py-4">
      <div className="flex items-center justify-between">
        <BrandLogo />
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
          <ShieldCheck className="h-4 w-4" /> Enlace seguro
        </span>
      </div>

      {doneEvidence ? (
        <div className="rounded-3xl border border-emerald-200 bg-white p-8 text-center shadow-sm space-y-4">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
          <h1 className="text-2xl font-extrabold text-slate-900">Contrato firmado</h1>
          <p className="text-sm text-slate-600">
            Tu firma electrónica simple quedó registrada con éxito para el contrato{" "}
            <strong>{contract?.contractNumber}</strong>.
          </p>
          <p className="rounded-xl bg-slate-50 px-4 py-2 text-xs font-mono text-slate-600 break-all">
            Constancia SHA-256: {doneEvidence}
          </p>
        </div>
      ) : error && !contract ? (
        <div className="rounded-3xl border border-red-200 bg-red-50 p-8 text-center text-sm font-semibold text-red-700">
          {error}
        </div>
      ) : !contract ? (
        <div className="rounded-3xl bg-white p-8 text-center text-sm text-slate-500">
          Cargando contrato...
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div
              className="rounded-2xl p-4 text-white"
              style={{ backgroundColor: contract.company.primaryColor || "#1D4ED8" }}
            >
              <p className="font-extrabold">{contract.company.businessName}</p>
              <p className="text-xs opacity-90">
                RUC {contract.company.ruc} · {contract.contractNumber}
              </p>
            </div>
            <h1 className="text-lg font-extrabold text-slate-900">{contract.title}</h1>
            <p className="text-xs text-slate-600">
              Importe: {contract.currency} {contract.amount.toFixed(2)} · Vigencia:{" "}
              {contract.durationMonths} meses
            </p>
            {inviteExpiresAt && (
              <p className="text-xs text-amber-700">
                Este enlace de firma vence el{" "}
                {new Date(inviteExpiresAt).toLocaleString("es-PE")}.
              </p>
            )}
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {contract.clausesJson.map((c, i) => (
                <div key={i} className="rounded-xl bg-slate-50 p-3 text-xs">
                  <p className="font-bold text-slate-900">{c.title}</p>
                  <p className="mt-1 text-slate-600">{c.body}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <PenTool className="h-5 w-5 text-brand-700" />
              Firma del destinatario
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                placeholder="Nombre completo"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                className="input-field text-sm"
              />
              <input
                type="text"
                placeholder="DNI / Documento"
                value={signerDoc}
                onChange={(e) => setSignerDoc(e.target.value)}
                className="input-field text-sm"
              />
            </div>

            <div className="overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50">
              <canvas
                ref={canvasRef}
                width={480}
                height={170}
                onPointerDown={startDraw}
                onPointerMove={moveDraw}
                onPointerUp={() => setIsDrawing(false)}
                onPointerLeave={() => setIsDrawing(false)}
                className="w-full h-40 touch-none cursor-crosshair"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const c = canvasRef.current;
                c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
              }}
              className="btn-secondary py-2 text-xs"
            >
              <Eraser className="h-4 w-4" />
              Limpiar firma
            </button>

            <div className="flex items-start gap-2 rounded-2xl bg-sky-50 p-3 text-xs text-sky-900">
              <Info className="h-4 w-4 shrink-0 text-sky-600 mt-0.5" />
              <span>
                Firma electrónica simple con registro de fecha, hora, dispositivo y hash SHA-256.
              </span>
            </div>

            {error && (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="btn-primary w-full"
            >
              {submitting ? "Registrando firma..." : "Confirmar y firmar contrato"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
