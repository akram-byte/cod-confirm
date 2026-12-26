import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every dashboard page is per-request owner data, so we keep classic
  // dynamic rendering instead of Cache Components (simpler, fewer gotchas).
  cacheComponents: false,
  // Order sheets (Excel, CSV) go through a server action.
  experimental: { serverActions: { bodySizeLimit: "4.4mb" } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
