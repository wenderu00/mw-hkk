import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Site estático (out/), servido por nginx na VPS. O cacheComponents ainda não funciona com export.
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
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
