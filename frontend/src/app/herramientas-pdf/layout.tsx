import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Herramientas PDF online",
  description:
    "Conoce las herramientas de goDocumento para unir, dividir, comprimir y convertir documentos PDF.",
  alternates: { canonical: "/herramientas-pdf" },
  openGraph: {
    title: "Herramientas PDF online | goDocumento",
    description:
      "Unir, dividir, comprimir y convertir documentos PDF con goDocumento.",
    url: "https://godocumento.es/herramientas-pdf",
  },
};

export default function PdfToolsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
