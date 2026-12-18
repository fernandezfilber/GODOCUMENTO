"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Presentation,
  RefreshCw,
  UploadCloud,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { API_BASE_URL, apiFetch, ApiError } from "@/lib/api";
import { createIdempotencyKey } from "@/lib/device";

interface ConversionJobItem {
  id: string;
  tool: string;
  inputFileName: string;
  outputFileName: string;
  outputStorageKey?: string | null;
  expiresAt?: string | null;
  status: string;
  createdAt: string;
}

const CONVERSION_OPTIONS = [
  {
    tool: "PDF_TO_WORD",
    label: "PDF a Word",
    ext: "DOCX",
    icon: FileText,
    color: "bg-blue-50 text-blue-700",
  },
  {
    tool: "PDF_TO_EXCEL",
    label: "PDF a Excel",
    ext: "XLSX",
    icon: FileSpreadsheet,
    color: "bg-emerald-50 text-emerald-700",
  },
  {
    tool: "PDF_TO_PPT",
    label: "PDF a PowerPoint",
    ext: "PPTX",
    icon: Presentation,
    color: "bg-orange-50 text-orange-600",
  },
] as const;

export default function ConverterPage() {
  const { isAuthenticated, plan, usage, refreshSession } = useAuth();
  const [selectedTool, setSelectedTool] = useState<string>("PDF_TO_WORD");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [jobs, setJobs] = useState<ConversionJobItem[]>([]);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastJob, setLastJob] = useState<ConversionJobItem | null>(null);
  const idempotencyRef = useRef(createIdempotencyKey());

  useEffect(() => {
    if (!isAuthenticated) return;
    apiFetch<{ jobs: ConversionJobItem[] }>("/conversions")
      .then((res) => setJobs(res.jobs))
      .catch(() => {});
  }, [isAuthenticated]);

  const handleConvert = async () => {
    if (!selectedFile || processing) return;
    setError(null);
    setLastJob(null);
    setProcessing(true);

    try {
      const formData = new FormData();
      formData.append("tool", selectedTool);
      formData.append("files", selectedFile);

      const res = await apiFetch<{ job: ConversionJobItem }>("/conversions", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyRef.current },
        body: formData,
      });

      setJobs((prev) => [res.job, ...prev.filter((j) => j.id !== res.job.id)]);
      setLastJob(res.job);
      setSelectedFile(null);
      idempotencyRef.current = createIdempotencyKey();
      await refreshSession();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo convertir el archivo.");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Convertidor de PDF</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Convierte tus archivos PDF a Word, Excel o PowerPoint editables
          </p>
        </div>
        <Link href="/herramientas-pdf" className="text-xs font-bold text-brand-700 hover:underline">
          Más herramientas →
        </Link>
      </div>

      <AuthGate
        title="Inicia sesión para convertir archivos"
        description="El procesamiento de PDF requiere una cuenta verificada para controlar cuotas y proteger tus documentos."
      >
        <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between rounded-2xl bg-brand-50 px-4 py-3 text-xs font-semibold text-brand-900">
            <span>Conversiones usadas este mes</span>
            <span>
              {usage?.conversionsRun ?? 0} / {plan?.maxConversionsPerMonth ?? 3}
            </span>
          </div>
          {plan?.code === "FREE" && (
            <p className="text-xs text-slate-600">
              El plan Gratis incluye 3 conversiones al mes. Los resultados se pueden descargar
              durante 24 horas y no se guardan en Mis Documentos.
            </p>
          )}

          <div className="space-y-2.5">
            {CONVERSION_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = selectedTool === opt.tool;
              return (
                <button
                  key={opt.tool}
                  type="button"
                  onClick={() => setSelectedTool(opt.tool)}
                  className={`flex w-full items-center justify-between rounded-2xl border p-4 text-left transition ${
                    active
                      ? "border-brand-600 bg-brand-50/40 ring-2 ring-brand-100"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${opt.color}`}>
                      <Icon className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900">{opt.label}</p>
                      <p className="text-xs text-slate-500">Salida editable .{opt.ext.toLowerCase()}</p>
                    </div>
                  </div>
                  <span
                    className={`h-5 w-5 rounded-full border-2 ${
                      active ? "border-brand-700 bg-brand-700" : "border-slate-300"
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50/30 p-6 text-center cursor-pointer hover:border-brand-400">
            <UploadCloud className="h-9 w-9 text-brand-700" />
            <p className="text-sm font-bold text-slate-800">
              {selectedFile ? selectedFile.name : "Selecciona un archivo o arrastra aquí"}
            </p>
            <p className="text-xs text-slate-500">
              PDF hasta 25 MB · Tablas complejas o PDF escaneados pueden requerir revisión manual
            </p>
            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0] || null);
                idempotencyRef.current = createIdempotencyKey();
              }}
              className="hidden"
            />
          </label>

          {error && (
            <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>
          )}

          {lastJob && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <span>{lastJob.outputFileName}</span>
                {lastJob.expiresAt && (
                  <span className="text-xs font-medium">
                    Disponible hasta {new Date(lastJob.expiresAt).toLocaleString("es-PE")}
                  </span>
                )}
              </div>
              <a
                href={`${API_BASE_URL}/conversions/${lastJob.id}/download`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <Download className="h-4 w-4" />
                Descargar resultado
              </a>
            </div>
          )}

          <button
            type="button"
            disabled={!selectedFile || processing}
            onClick={handleConvert}
            className="btn-primary w-full"
          >
            <RefreshCw className={`h-5 w-5 ${processing ? "animate-spin" : ""}`} />
            {processing ? "Procesando archivo..." : "Convertir archivo"}
          </button>
        </div>

        {jobs.length > 0 && (
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Conversiones recientes</h2>
            <div className="space-y-2">
              {jobs.slice(0, 6).map((job) => (
                <div
                  key={job.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-800">
                      {job.outputFileName || job.inputFileName}
                    </p>
                    <p className="text-slate-500">{job.tool.replaceAll("_", " ")}</p>
                  </div>
                  {job.outputStorageKey ? (
                    <a
                      href={`${API_BASE_URL}/conversions/${job.id}/download`}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-2.5 py-1.5 font-bold text-brand-700 hover:bg-brand-100 shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Descargar
                    </a>
                  ) : (
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        job.expiresAt
                          ? "bg-slate-100 text-slate-500"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {job.expiresAt ? "Descarga expirada" : "Listo"}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </AuthGate>
    </div>
  );
}
