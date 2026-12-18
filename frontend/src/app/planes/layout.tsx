import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Planes y precios para contratos online",
  description:
    "Compara los planes de goDocumento para crear contratos, gestionar firmas electrónicas simples y trabajar con documentos PDF.",
  alternates: { canonical: "/planes" },
  openGraph: {
    title: "Planes y precios | goDocumento",
    description:
      "Compara los planes de goDocumento para crear contratos y gestionar documentos PDF.",
    url: "https://godocumento.es/planes",
  },
};

export default function PlansLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
