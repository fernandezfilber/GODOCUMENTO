"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Calendar, CheckCircle2, Eraser, Info, PenTool, Upload } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, ApiError } from "@/lib/api";
import { canvasHasSignature } from "@/lib/signature";

export default function SignContractPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const [tab, setTab] = useState<"DRAW" | "UPLOAD" | "AUTO">("DRAW");
  const [signerName, setSignerName] = useState(user?.fullName || "");
  const [signerDoc, setSignerDoc] = useState("");
  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const endDraw = () => {
    setIsDrawing(false);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setUploadedPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSignature = async () => {
    if (!signerName.trim()) {
      setError("Ingresa el nombre completo del firmante.");
      return;
    }
    if (tab === "DRAW" && (!canvasRef.current || !canvasHasSignature(canvasRef.current))) {
      setError("Dibuja tu firma antes de guardarla.");
      return;
    }
    if (tab === "UPLOAD" && !uploadedPreview) {
      setError("Sube una imagen de tu firma antes de guardarla.");
      return;
    }

    setError(null);
    setSaving(true);
    try {
      let signatureImageData: string | undefined;
      if (tab === "DRAW" && canvasRef.current) {
        signatureImageData = canvasRef.current.toDataURL("image/png");
      } else if (tab === "UPLOAD" && uploadedPreview) {
        signatureImageData = uploadedPreview;
      }

      await apiFetch(`/contracts/${params.id}/sign`, {
        method: "POST",
        body: JSON.stringify({
          signerName,
          signerDoc: signerDoc || undefined,
          method: tab,
          signatureImageData,
        }),
      });

      router.push(`/contratos/${params.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar la firma.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="flex items-center gap-3">
        <Link
          href={`/contratos/${params.id}`}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Firma Digital</h1>
          <p className="text-xs text-slate-500">Registro de evidencia y sellado de fecha/hora</p>
        </div>
      </div>

      <AuthGate>
        <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
          {/* Tabs matching prototype */}
          <div className="grid grid-cols-3 rounded-2xl bg-slate-100 p-1">
            {[
              { id: "DRAW", label: "Dibujar" },
              { id: "UPLOAD", label: "Subir" },
              { id: "AUTO", label: "Automática" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as "DRAW" | "UPLOAD" | "AUTO")}
                className={`rounded-xl py-2.5 text-xs font-bold transition ${
                  tab === item.id
                    ? "bg-white text-brand-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              placeholder="Nombre completo del firmante"
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              className="input-field text-sm"
            />
            <input
              type="text"
              placeholder="DNI / Documento (opcional)"
              value={signerDoc}
              onChange={(e) => setSignerDoc(e.target.value)}
              className="input-field text-sm"
            />
          </div>

          {tab === "DRAW" && (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50">
                <canvas
                  ref={canvasRef}
                  width={480}
                  height={190}
                  onPointerDown={startDraw}
                  onPointerMove={moveDraw}
                  onPointerUp={endDraw}
                  onPointerLeave={endDraw}
                  className="w-full h-44 touch-none cursor-crosshair"
                />
              </div>
              <button type="button" onClick={clearCanvas} className="btn-secondary py-2.5 text-sm">
                <Eraser className="h-4 w-4" />
                Limpiar trazo
              </button>
            </div>
          )}

          {tab === "UPLOAD" && (
            <div className="space-y-3">
              <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 cursor-pointer hover:border-brand-400">
                <Upload className="h-8 w-8 text-brand-700" />
                <span className="text-sm font-bold text-slate-700">
                  Subir imagen de firma (PNG o JPG)
                </span>
                <input type="file" accept="image/png,image/jpeg" onChange={handleImageUpload} className="hidden" />
              </label>
              {uploadedPreview && (
                <img
                  src={uploadedPreview}
                  alt="Vista previa de firma"
                  className="mx-auto max-h-28 rounded-xl border border-slate-200 bg-white p-2"
                />
              )}
            </div>
          )}

          {tab === "AUTO" && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center">
              <PenTool className="mx-auto h-7 w-7 text-brand-700" />
              <p className="mt-2 font-serif text-2xl italic text-slate-800">
                {signerName || user?.fullName || "Firma Electrónica"}
              </p>
              <p className="mt-1 text-xs text-slate-500">Firma generada automáticamente</p>
            </div>
          )}

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Calendar className="h-4 w-4 text-brand-700" />
            <span>Fecha y hora registrada: {new Date().toLocaleString("es-PE")}</span>
          </div>

          {/* Legal clarity required by Plan Maestro PDF */}
          <div className="flex items-start gap-2.5 rounded-2xl bg-sky-50 p-3.5 text-xs text-sky-900">
            <Info className="h-4 w-4 shrink-0 text-sky-600 mt-0.5" />
            <span>
              Esta es una <strong>firma electrónica simple</strong> con registro de fecha, hora,
              dispositivo y hash SHA-256. No equivale a una firma digital con certificado emitido por
              entidad acreditada.
            </span>
          </div>

          {error && (
            <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={handleSaveSignature}
            className="btn-primary w-full"
          >
            <CheckCircle2 className="h-5 w-5" />
            {saving ? "Registrando firma..." : "Guardar firma"}
          </button>
        </div>
      </AuthGate>
    </div>
  );
}
