"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Crown,
  Download,
  FileInput,
  Image as ImageIcon,
  Lock,
  Minimize2,
  ScanText,
  Scissors,
  Unlock,
  UploadCloud,
  X,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { API_BASE_URL, apiFetch, ApiError } from "@/lib/api";
import { createIdempotencyKey } from "@/lib/device";

const TOOLS = [
  { id: "MERGE_PDF", name: "Unir PDF", desc: "Combina 2 o más PDF", multiple: true, accept: ".pdf", icon: FileInput, color: "bg-red-50 text-red-600" },
  { id: "SPLIT_PDF", name: "Dividir PDF", desc: "Extrae páginas (ej. 1-2)", multiple: false, accept: ".pdf", icon: Scissors, color: "bg-sky-50 text-sky-600" },
  { id: "COMPRESS_PDF", name: "Comprimir PDF", desc: "Optimiza tamaño", multiple: false, accept: ".pdf", icon: Minimize2, color: "bg-emerald-50 text-emerald-600" },
  { id: "PROTECT_PDF", name: "Proteger PDF", desc: "Sello de protección", multiple: false, accept: ".pdf", icon: Lock, color: "bg-brand-50 text-brand-700" },
  { id: "UNLOCK_PDF", name: "Desbloquear PDF", desc: "Quita restricciones", multiple: false, accept: ".pdf", icon: Unlock, color: "bg-amber-50 text-amber-600" },
  { id: "OCR_PDF", name: "OCR Texto", desc: "Extrae texto de PDF", multiple: false, accept: ".pdf", icon: ScanText, color: "bg-purple-50 text-purple-600" },
  { id: "IMAGE_TO_PDF", name: "Imagen a PDF", desc: "JPG o PNG a PDF", multiple: true, accept: "image/png,image/jpeg", icon: ImageIcon, color: "bg-indigo-50 text-indigo-600" },
];

export default function PdfToolsPage() {
  const { refreshSession } = useAuth();
  const [activeTool, setActiveTool] = useState<(typeof TOOLS)[number] | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [pageRange, setPageRange] = useState("1");
  const [processing, setProcessing] = useState(false);
  const [resultJob, setResultJob] = useState<{ id: string; outputFileName: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRunTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTool || files.length === 0 || processing) return;

    setProcessing(true);
    setErrorMsg(null);
    setResultJob(null);

    try {
      const formData = new FormData();
      formData.append("tool", activeTool.id);
      if (activeTool.id === "SPLIT_PDF") {
        formData.append("pageRange", pageRange);
      }
      files.forEach((f) => formData.append("files", f));

      const res = await apiFetch<{ job: { id: string; outputFileName: string } }>("/conversions", {
        method: "POST",
        headers: { "Idempotency-Key": createIdempotencyKey() },
        body: formData,
      });

      setResultJob(res.job);
      setFiles([]);
      await refreshSession();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "No se pudo procesar el archivo.");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Herramientas PDF</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Elige una herramienta, sube tus archivos y descarga el resultado al instante
        </p>
      </div>

      <AuthGate
        title="Inicia sesión para usar Herramientas PDF"
        description="Necesitas una cuenta activa para procesar y guardar archivos PDF."
      >
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => {
                  setActiveTool(tool);
                  setFiles([]);
                  setResultJob(null);
                  setErrorMsg(null);
                }}
                className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm transition hover:border-brand-300 active:scale-[0.98]"
              >
                <div className={`flex h-12 w-12 items-center justify-center rounded-2xl ${tool.color}`}>
                  <Icon className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">{tool.name}</p>
                  <p className="text-[11px] text-slate-500">{tool.desc}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Premium Plan Banner matching prototype */}
        <div className="rounded-3xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-5 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
            <Crown className="h-6 w-6" />
          </div>
          <div>
            <p className="text-base font-extrabold text-slate-900">Plan Premium</p>
            <p className="text-xs text-slate-600">
              Accede a mayor capacidad de procesamiento y hasta 50 GB de almacenamiento
            </p>
          </div>
          <Link
            href="/planes"
            className="inline-flex items-center justify-center rounded-2xl bg-amber-500 px-6 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-amber-600"
          >
            Mejorar Plan
          </Link>
        </div>
      </AuthGate>

      {/* Interactive Tool Drawer/Modal */}
      {activeTool && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-3 sm:p-4">
          <form
            onSubmit={handleRunTool}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">{activeTool.name}</h2>
                <p className="text-xs text-slate-500">{activeTool.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTool(null)}
                className="rounded-xl bg-slate-100 p-2 text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50/30 p-6 text-center cursor-pointer hover:border-brand-400">
              <UploadCloud className="h-8 w-8 text-brand-700" />
              <span className="text-sm font-bold text-slate-800">
                {files.length > 0
                  ? `${files.length} archivo(s) seleccionado(s)`
                  : activeTool.multiple
                  ? "Selecciona 2 o más archivos"
                  : "Selecciona tu archivo"}
              </span>
              {files.length > 0 && (
                <span className="text-xs text-slate-500 truncate max-w-full">
                  {files.map((f) => f.name).join(", ")}
                </span>
              )}
              <input
                type="file"
                multiple={activeTool.multiple}
                accept={activeTool.accept}
                onChange={(e) => setFiles(Array.from(e.target.files || []))}
                className="hidden"
              />
            </label>

            {activeTool.id === "SPLIT_PDF" && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Páginas a extraer (ej: 1 o 1-3)
                </label>
                <input
                  type="text"
                  value={pageRange}
                  onChange={(e) => setPageRange(e.target.value)}
                  className="input-field text-sm"
                />
              </div>
            )}

            {errorMsg && (
              <p className="rounded-2xl bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                {errorMsg}
              </p>
            )}

            {resultJob && (
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
                <span className="flex items-center gap-1.5 truncate">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  {resultJob.outputFileName}
                </span>
                <a
                  href={`${API_BASE_URL}/conversions/${resultJob.id}/download`}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-white shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar
                </a>
              </div>
            )}

            <button
              type="submit"
              disabled={files.length === 0 || processing}
              className="btn-primary w-full"
            >
              {processing ? "Procesando..." : `Ejecutar ${activeTool.name}`}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
