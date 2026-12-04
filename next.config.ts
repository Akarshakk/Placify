import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  serverExternalPackages: ["pdf-parse", "pdfkit"],
  partialPrefetching: true,
};

export default nextConfig;
