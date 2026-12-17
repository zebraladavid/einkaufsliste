import type { NextConfig } from "next";

// GitHub Pages liefert ein Projekt unter https://<user>.github.io/<repo>/ aus.
// Die GitHub Action setzt NEXT_PUBLIC_BASE_PATH automatisch (z. B. "/einkaufsliste").
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
