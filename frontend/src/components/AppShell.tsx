"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Building2,
  Crown,
  FilePlus2,
  FileText,
  FolderOpen,
  HelpCircle,
  Home,
  Laptop,
  RefreshCw,
  ShieldCheck,
  Shield,
  User,
  Users,
  Wrench,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";

const AUTH_ROUTES = new Set(["/login", "/registro"]);

const MOBILE_TABS = [
  { href: "/", label: "Inicio", icon: Home },
  { href: "/contratos", label: "Contratos", icon: FileText },
  { href: "/archivos", label: "Archivos", icon: FolderOpen },
  { href: "/convertir", label: "Convertir", icon: RefreshCw },
  { href: "/cuenta", label: "Cuenta", icon: User },
];

const SIDEBAR_GROUPS = [
  {
    title: "Principal",
    items: [
      { href: "/", label: "Panel Principal", icon: Home },
      { href: "/contratos/nuevo", label: "Generar Contrato", icon: FilePlus2 },
      { href: "/contratos", label: "Mis Contratos", icon: FileText },
      { href: "/archivos", label: "Mis Documentos", icon: FolderOpen },
    ],
  },
  {
    title: "Herramientas PDF",
    items: [
      { href: "/convertir", label: "Convertidor PDF", icon: RefreshCw },
      { href: "/herramientas-pdf", label: "Herramientas PDF", icon: Wrench },
    ],
  },
  {
    title: "Empresa y Plan",
    items: [
      { href: "/empresa", label: "Mi Empresa", icon: Building2 },
      { href: "/equipo", label: "Equipo", icon: Users },
      { href: "/estadisticas", label: "Estadísticas", icon: BarChart3 },
      { href: "/planes", label: "Planes Premium", icon: Crown },
    ],
  },
  {
    title: "Cuenta y Soporte",
    items: [
      { href: "/cuenta", label: "Perfil y Seguridad", icon: User },
      { href: "/ayuda", label: "Centro de Ayuda", icon: HelpCircle },
    ],
  },
  {
    title: "Administración",
    items: [{ href: "/administracion", label: "Usuarios y planes", icon: Shield }],
  },
];

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" aria-label="goDocumento, inicio" className="inline-flex items-center">
      <Image
        src={compact ? "/icon.svg" : "/logo-godocumento.svg"}
        alt=""
        aria-hidden="true"
        width={compact ? 48 : 240}
        height={compact ? 48 : 52}
        unoptimized
        className={compact ? "h-12 w-12" : "h-auto w-60 max-w-full"}
      />
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    user,
    currentDevice,
    isAuthenticated,
    plan,
    companyRole,
    canManageTeam,
  } = useAuth();

  if (AUTH_ROUTES.has(pathname)) {
    return <div className="min-h-screen bg-slate-50">{children}</div>;
  }

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] md:flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-72 md:flex-col md:fixed md:inset-y-0 border-r border-slate-200 bg-white">
        <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
          <BrandLogo />
        </div>

        <div className="p-4">
          <Link href="/contratos/nuevo" className="btn-primary w-full text-sm py-3">
            <FilePlus2 className="h-5 w-5" />
            Nuevo Contrato
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
          {SIDEBAR_GROUPS.filter(
            (group) => group.title !== "Administración" || user?.role === "ADMIN"
          ).map((group) => (
            <div key={group.title}>
              <p className="px-3 mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                {group.title}
              </p>
              <div className="space-y-1">
                {group.items
                  .filter((item) => item.href !== "/equipo" || canManageTeam)
                  .map((item) => {
                    const Icon = item.icon;
                    const active = isActive(item.href);
                    const label =
                      item.href === "/contratos" && companyRole === "MEMBER"
                        ? "Contratos del equipo"
                        : item.label;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                          active
                            ? "bg-brand-50 text-brand-700"
                            : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                        }`}
                      >
                        <Icon className={`h-5 w-5 ${active ? "text-brand-700" : "text-slate-400"}`} />
                        {label}
                      </Link>
                  );
                  })}
              </div>
            </div>
          ))}
        </nav>

        {/* Sidebar Footer: Security + User / Login */}
        <div className="border-t border-slate-100 p-4 space-y-3">
          {currentDevice && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              <Laptop className="h-4 w-4 shrink-0 text-emerald-600" />
              <span className="truncate">Dispositivo: {currentDevice.label}</span>
            </div>
          )}

          {isAuthenticated && user ? (
            <Link
              href="/cuenta"
              className="flex items-center gap-3 rounded-xl border border-slate-200 p-2.5 hover:bg-slate-50"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white">
                {user.fullName
                  .split(" ")
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join("")
                  .toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900">{user.fullName}</p>
                <p className="truncate text-xs text-slate-500">
                  Plan {companyRole === "MEMBER" ? "Empresa (equipo)" : plan?.name || "Gratis"}
                </p>
              </div>
            </Link>
          ) : (
            <Link href="/login" className="btn-secondary w-full py-2.5 text-sm">
              <ShieldCheck className="h-4 w-4 text-brand-700" />
              Iniciar sesión
            </Link>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-72 flex flex-col min-h-screen">
        {/* Mobile Top Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur md:hidden">
          <BrandLogo />
          <div className="flex items-center gap-2">
            {isAuthenticated && user ? (
              <Link
                href="/cuenta"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white"
                aria-label="Mi cuenta"
              >
                {user.fullName.slice(0, 2).toUpperCase()}
              </Link>
            ) : (
              <Link
                href="/login"
                className="rounded-xl bg-brand-50 px-3 py-2 text-xs font-bold text-brand-700"
              >
                Ingresar
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 py-5 pb-28 md:px-8 md:py-8 md:pb-10 max-w-5xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation */}
      <nav
        aria-label="Navegación principal móvil"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden"
      >
        <div className="grid grid-cols-5">
          {MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = isActive(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`flex min-h-[62px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-semibold transition ${
                  active ? "text-brand-700" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? "stroke-[2.4]" : "stroke-[1.9]"}`} />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
