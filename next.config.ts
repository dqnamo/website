import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const projectRoot = dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // Every page is prerendered, so the site builds to plain files in out/ that
  // Cloudflare serves as Workers static assets (see wrangler.jsonc). Redirects
  // are in public/_redirects, and /ingest is proxied by worker/index.ts.
  output: "export",
  turbopack: {
    root: projectRoot,
  },
  // There's no server to resize images, so they're served as they are.
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
