"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Download,
  FileCheck2,
  FileText,
  Folder,
  PenTool,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { API_BASE_URL, ApiError, apiFetch } from "@/lib/api";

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
  const { isAuthenticated, plan, refreshSession } = useAuth();
  const hasCloudStorage = Boolean(plan && plan.code !== "FREE" && plan.maxStorageBytes > 0);
  const [selectedFolder, setSelectedFolder] = useState<string>("ALL");
  const [query, setQuery] = useState("");
  const [counts, setCounts] = useState<Record<string, number>>({
    CONTRACTS: 0,
    CONVERTED: 0,
    SIGNATURES: 0,
    OTHER: 0,
  });
  const [files, setFiles] = useState<FileItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFiles = useCallback(() => {
    if (!isAuthenticated) return;
    const params = new URLSearchParams({ folder: selectedFolder });
    if (query.trim()) params.set("q", query.trim());
    apiFetch<{ counts: Record<string, number>; files: FileItem[] }>(`/files?${params.toString()}`)
      .then((res) => {
        setCounts(res.counts);
        setFiles(res.files);
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : "No se pudieron cargar tus archivos.");
      });
  }, [isAuthenticated, selectedFolder, query]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", selectedFolder === "ALL" ? "OTHER" : selectedFolder);
      await apiFetch("/files/upload", { method: "POST", body: formData });
      loadFiles();
      await refreshSession();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo subir el archivo.");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("¿Eliminar este archivo de tu biblioteca?")) return;
    setError(null);
    try {
      await apiFetch(`/files/${id}`, { method: "DELETE" });
      loadFiles();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo eliminar el archivo.");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Mis Documentos</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Biblioteca privada de contratos, archivos convertidos y constancias
          </p>
        </div>

        {isAuthenticated && hasCloudStorage && (
          <label className="btn-primary py-2.5 px-4 text-sm cursor-pointer shrink-0">
            <Upload className="h-4 w-4" />
            {uploading ? "Subiendo..." : "Subir archivo"}
            <input type="file" onChange={handleUpload} className="hidden" />
          </label>
        )}
      </div>

      <AuthGate
        title="Tu biblioteca privada está protegida"
        description="Inicia sesión para consultar, subir y descargar tus documentos almacenados."
      >
        {isAuthenticated && !hasCloudStorage && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            El plan Gratis no incluye biblioteca ni almacenamiento de archivos. Puedes convertir
            hasta 3 archivos al mes y descargar cada resultado durante 24 horas.{" "}
            <a href="/planes" className="font-bold underline">
              Ver planes
            </a>
          </div>
        )}

        {error && (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">
            {error}
          </p>
        )}

        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-3.5 h-5 w-5 text-slate-400" />
          <input
            type="search"
            placeholder="Buscar en mis documentos..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="input-field pl-11 py-3 text-sm"
          />
        </div>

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
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={`${API_BASE_URL}/files/${file.id}/download`}
                    className="inline-flex items-center gap-1 rounded-xl bg-brand-50 px-3 py-2 text-xs font-bold text-brand-700 hover:bg-brand-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Descargar
                  </a>
                  <button
                    type="button"
                    onClick={() => handleDelete(file.id)}
                    className="rounded-xl bg-red-50 p-2 text-red-600 hover:bg-red-100"
                    aria-label="Eliminar archivo"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </AuthGate>
    </div>
  );
}
