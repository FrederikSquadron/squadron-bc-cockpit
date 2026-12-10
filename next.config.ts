import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // The start page is the customer list for now (later: the environment list).
  async redirects() {
    return [{ source: "/", destination: "/klanten", permanent: false }];
  },
  partialPrefetching: true,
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
