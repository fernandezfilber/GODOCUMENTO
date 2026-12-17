"use client";

import React, { useEffect, useState } from "react";
import { FileCheck2, FileText, Folder, PenTool, RefreshCw } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { API_BASE_URL, apiFetch } from "@/lib/api";

interface FileItem {
  id: string;
  contractId?: string | null;
  folder: "CONTRACTS" | "CONVERTED" | "SIGNATURES" | "OTHER";
  fileName: string;
  sizeBytes: number;
  createdAt: string;
}

const FOLDERS = [
  { key: "CONTRACTS", label: "Contratos", icon: FileText, color: "bg-brand-50 text-brand-700" },
  { key: "CONVERTED", label: "Convertidos", icon: RefreshCw, color: "bg-sky-50 text-sky-600" },
  { key: "SIGNATURES", label: "Firmas", icon: PenTool, color: "bg-purple-50 text-purple-600" },
  { key: "OTHER", label: "Otros", icon: Folder, color: "bg-amber-50 text-amber-600" },
] as const;

export default function FilesPage() {
  const { isAuthenticated } = useAuth();
  const [selectedFolder, setSelectedFolder] = useState<string>("ALL");
  const [counts, setCounts] = useState<Record<string, number>>({
    CONTRACTS: 0,
    CONVERTED: 0,
    SIGNATURES: 0,
    OTHER: 0,
  });
  const [files, setFiles] = useState<FileItem[]>([]);

  useEffect(() => {
    if (!isAuthenticated) return;
    apiFetch<{ counts: Record<string, number>; files: FileItem[] }>(
      `/files?folder=${selectedFolder}`
    )
      .then((res) => {
        setCounts(res.counts);
        setFiles(res.files);
      })
      .catch(() => {});
  }, [isAuthenticated, selectedFolder]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Mis Documentos</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Biblioteca privada de contratos, archivos convertidos y constancias
        </p>
      </div>

      <AuthGate
        title="Tu biblioteca privada está protegida"
        description="Inicia sesión para consultar y descargar tus documentos almacenados."
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {FOLDERS.map((f) => {
            const Icon = f.icon;
            const active = selectedFolder === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setSelectedFolder((prev) => (prev === f.key ? "ALL" : f.key))}
                className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition ${
                  active
                    ? "border-brand-600 bg-brand-50/40 ring-2 ring-brand-100"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${f.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">{f.label}</p>
                  <p className="text-xs text-slate-500">{counts[f.key] ?? 0} archivos</p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          {files.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              No hay archivos en esta carpeta todavía.
            </div>
          ) : (
            files.map((file) => (
              <div
                key={file.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-brand-700">
                    <FileCheck2 className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{file.fileName}</p>
                    <p className="text-xs text-slate-500">
                      {(file.sizeBytes / 1024).toFixed(1)} KB ·{" "}
                      {new Date(file.createdAt).toLocaleDateString("es-PE")}
                    </p>
                  </div>
                </div>
                {file.contractId && (
                  <a
                    href={`${API_BASE_URL}/contracts/${file.contractId}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl bg-brand-50 px-3.5 py-2 text-xs font-bold text-brand-700 hover:bg-brand-100"
                  >
                    Abrir PDF
                  </a>
                )}
              </div>
            ))
          )}
        </div>
      </AuthGate>
    </div>
  );
}
