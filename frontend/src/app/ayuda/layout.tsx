import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Ayuda sobre contratos y documentos PDF",
  description:
    "Encuentra respuestas sobre contratos online, firma electrónica simple y herramientas PDF de goDocumento.",
  alternates: { canonical: "/ayuda" },
  openGraph: {
    title: "Centro de ayuda | goDocumento",
    description:
      "Resuelve dudas sobre contratos, firmas electrónicas simples y documentos PDF.",
    url: "https://godocumento.es/ayuda",
  },
};

export default function HelpLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
