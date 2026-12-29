import type { NextConfig } from "next";

// PassPal's address is passpal.ng. Every old Vercel address forwards there, keeping the page and anything after "?".
const OLD_HOSTS = ["passpal-app.vercel.app", "passpal-v2.vercel.app"];

const nextConfig: NextConfig = {
  // The tabs are fetched ahead of time and kept for 30 minutes (Next's own 5 made them slow again), so a tap opens them at once.
  // Home and Profile bring their numbers up to date by themselves (lib/useFresh.ts); the other tabs always did.
  experimental: { staleTimes: { static: 1800 } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // No other site may show PassPal inside a frame and trick a student into tapping it.
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      { source: "/fonts/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
  async redirects() {
    return OLD_HOSTS.map((host) => ({
      source: "/:path*",
      has: [{ type: "host" as const, value: host }],
      destination: "https://passpal.ng/:path*",
      permanent: true,
    }));
  },
};

export default nextConfig;
