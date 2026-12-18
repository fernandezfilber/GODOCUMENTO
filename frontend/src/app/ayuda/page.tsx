"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Headphones,
  HelpCircle,
  Mail,
  MessageCircle,
  Search,
  Send,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, ApiError } from "@/lib/api";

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

interface TicketItem {
  id: string;
  subject: string;
  status: string;
  createdAt: string;
}

export default function HelpPage() {
  const { user, isAuthenticated } = useAuth();
  const [query, setQuery] = useState("");
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [email, setEmail] = useState(user?.email || "");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const whatsappNumber = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "").replace(/\D/g, "");

  useEffect(() => {
    if (user?.email) setEmail(user.email);
  }, [user]);

  useEffect(() => {
    if (!isAuthenticated) return;
    apiFetch<{ tickets: TicketItem[] }>("/support/tickets")
      .then((res) => setTickets(res.tickets))
      .catch(() => {});
  }, [isAuthenticated, sent]);

  const filtered = FAQS.filter(
    (item) =>
      item.q.toLowerCase().includes(query.toLowerCase()) ||
      item.a.toLowerCase().includes(query.toLowerCase())
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSent(false);
    try {
      await apiFetch("/support/tickets", {
        method: "POST",
        body: JSON.stringify({ email, subject, message }),
      });
      setSent(true);
      setSubject("");
      setMessage("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo enviar la consulta.");
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Centro de Ayuda</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Respuestas rápidas, guías móviles y contacto directo con soporte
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
        <a
          href={`mailto:soporte@godocumento.com`}
          className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <Mail className="h-8 w-8 text-brand-700" />
          <div>
            <p className="text-sm font-bold text-slate-900">Correo directo</p>
            <p className="text-xs text-slate-500">soporte@godocumento.com</p>
          </div>
        </a>
        {whatsappNumber.length >= 8 && whatsappNumber.length <= 15 && (
          <a
            href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
              "Hola, necesito ayuda con goDocumento."
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm hover:bg-emerald-50"
          >
            <MessageCircle className="h-8 w-8 text-emerald-600" />
            <div>
              <p className="text-sm font-bold text-slate-900">WhatsApp de soporte</p>
              <p className="text-xs text-slate-500">Escríbenos y te ayudamos</p>
            </div>
          </a>
        )}
      </div>

      {/* Contact Support Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
      >
        <div className="flex items-center gap-2.5">
          <Headphones className="h-5 w-5 text-brand-700" />
          <h2 className="text-base font-bold text-slate-900">¿Necesitas ayuda? Escríbenos</h2>
        </div>

        <input
          type="email"
          required
          placeholder="Tu correo de contacto"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="input-field text-sm"
        />
        <input
          type="text"
          required
          minLength={4}
          placeholder="Asunto (ej. Problema con conversión o empresa)"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="input-field text-sm"
        />
        <textarea
          required
          minLength={10}
          rows={3}
          placeholder="Describe tu consulta..."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="input-field text-sm"
        />

        {sent && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Ticket enviado correctamente. Te responderemos pronto.
          </div>
        )}
        {error && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {error}
          </p>
        )}

        <button type="submit" className="btn-primary w-full text-sm">
          <Send className="h-4 w-4" />
          Enviar consulta
        </button>
      </form>

      {tickets.length > 0 && (
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-2">
          <h3 className="text-sm font-bold text-slate-900">Tus consultas recientes</h3>
          {tickets.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs"
            >
              <span className="font-semibold text-slate-800">{t.subject}</span>
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 font-bold text-brand-700">
                {t.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
