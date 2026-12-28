import type { MetadataRoute } from "next";

// Tells Google which pages it may show in search results: the public ones, not the student's own screens.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/auth/", "/admin", "/home", "/onboarding", "/study", "/practice", "/library", "/kiki$", "/kiki?", "/tutors", "/me", "/buddies", "/leaderboard", "/challenge", "/offline"] },
    sitemap: "https://passpal.ng/sitemap.xml",
  };
}
