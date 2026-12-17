"use client";

import React, { useState } from "react";
import { ChevronDown, Headphones, HelpCircle, Mail, PlayCircle, Search } from "lucide-react";

const FAQS = [
  {
    q: "¿Puedo generar documentos sin registrarme o recargando la página?",
    a: "No. Por seguridad y control de cuotas, goDocumento exige una cuenta verificada y utiliza tickets únicos de servidor con clave de idempotencia para impedir duplicados al recargar.",
  },
  {
    q: "¿Cómo funciona el reconocimiento de dispositivo?",
    a: "Cada dispositivo recibe un identificador firmado en cookie HttpOnly vinculado a tus sesiones. Puedes consultar y revocar tus dispositivos en Mi Cuenta.",
  },
  {
    q: "¿La firma electrónica tiene validez legal?",
    a: "goDocumento registra firma electrónica simple con fecha, hora, dispositivo y huella SHA-256. No debe confundirse con una firma digital basada en certificado acreditado.",
  },
  {
    q: "¿Cómo verifico mi cuenta con Google?",
    a: "En Inicio de sesión o Registro, usa el botón de Google. El servidor valida criptográficamente el token de Google y exige que tu correo esté verificado en Google.",
  },
];

export default function HelpPage() {
  const [query, setQuery] = useState("");
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  const filtered = FAQS.filter(
    (item) =>
      item.q.toLowerCase().includes(query.toLowerCase()) ||
      item.a.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Centro de Ayuda</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Respuestas rápidas, guías móviles y contacto con soporte
        </p>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-3.5 h-5 w-5 text-slate-400" />
        <input
          type="search"
          placeholder="Buscar ayuda..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="input-field pl-11"
        />
      </div>

      <div className="space-y-2.5">
        {filtered.map((item, idx) => {
          const open = openIdx === idx;
          return (
            <div
              key={item.q}
              className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm"
            >
              <button
                type="button"
                onClick={() => setOpenIdx(open ? null : idx)}
                className="flex w-full items-center justify-between gap-3 p-4 text-left"
              >
                <span className="flex items-center gap-2.5 text-sm font-bold text-slate-900">
                  <HelpCircle className="h-5 w-5 shrink-0 text-brand-700" />
                  {item.q}
                </span>
                <ChevronDown
                  className={`h-5 w-5 shrink-0 text-slate-400 transition ${
                    open ? "rotate-180" : ""
                  }`}
                />
              </button>
              {open && (
                <div className="border-t border-slate-100 px-4 py-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {item.a}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <PlayCircle className="h-8 w-8 text-brand-700" />
          <div>
            <p className="text-sm font-bold text-slate-900">Tutoriales cortos</p>
            <p className="text-xs text-slate-500">Guías paso a paso para móvil</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <Mail className="h-8 w-8 text-emerald-600" />
          <div>
            <p className="text-sm font-bold text-slate-900">Contacto Soporte</p>
            <p className="text-xs text-slate-500">soporte@godocumento.com</p>
          </div>
        </div>
      </div>

      <div className="rounded-3xl bg-brand-50 p-5 text-center space-y-2">
        <Headphones className="mx-auto h-9 w-9 text-brand-700" />
        <p className="text-base font-extrabold text-slate-900">¿Necesitas ayuda?</p>
        <p className="text-xs text-slate-600">Estamos aquí para ayudarte con tu cuenta o empresa.</p>
      </div>
    </div>
  );
}
