import type { MetadataRoute } from "next";

// The public pages, for Google. Add a line here when a new public page is made.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://passpal.ng/", priority: 1 },
    { url: "https://passpal.ng/login", priority: 0.6 },
    { url: "https://passpal.ng/refunds", priority: 0.3 },
    { url: "https://passpal.ng/privacy", priority: 0.3 },
    { url: "https://passpal.ng/terms", priority: 0.3 },
  ];
}
