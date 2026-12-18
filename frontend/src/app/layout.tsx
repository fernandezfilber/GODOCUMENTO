import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  metadataBase: new URL("https://godocumento.es"),
  title: {
    default: "goDocumento | Contratos y documentos online en Perú",
    template: "%s | goDocumento",
  },
  description:
    "Crea contratos de servicios, registra firmas electrónicas simples y gestiona documentos PDF online desde Perú.",
  applicationName: "goDocumento",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: ["/icon.svg"],
  },
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "es_PE",
    siteName: "goDocumento",
    title: "goDocumento | Contratos y documentos online en Perú",
    description:
      "Crea contratos de servicios, registra firmas electrónicas simples y gestiona documentos PDF online desde Perú.",
    url: "https://godocumento.es/",
  },
  twitter: {
    card: "summary",
    title: "goDocumento | Contratos y documentos online en Perú",
    description:
      "Crea contratos de servicios, registra firmas electrónicas simples y gestiona documentos PDF online desde Perú.",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>
        <AuthProvider>
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
