import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  reactStrictMode: true,
  // Render builds on Linux; keep the source maps budget small so the export
  // uploads quickly.
  productionBrowserSourceMaps: false,
};

export default nextConfig;
