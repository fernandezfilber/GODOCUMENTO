import type { MetadataRoute } from "next";

const siteUrl = "https://godocumento.es";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${siteUrl}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${siteUrl}/planes`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/herramientas-pdf`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/ayuda`, changeFrequency: "monthly", priority: 0.5 },
  ];
}
