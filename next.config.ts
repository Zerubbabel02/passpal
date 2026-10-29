import type { NextConfig } from "next";

// PassPal's address is passpal.ng. Every old Vercel address forwards there, keeping the page and anything after "?".
const OLD_HOSTS = ["passpal-app.vercel.app", "passpal-v2.vercel.app"];

const nextConfig: NextConfig = {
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
