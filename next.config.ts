import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  // The engine and DB layer are plain TypeScript in src/.
  turbopack: { root: __dirname },
  // Local databases, program builds and test data never ship in the server bundle.
  outputFileTracingExcludes: { "/*": ["data/**", "anchor/**", "eval/cache/**", "tests/**", "scripts/**", "docs/**"] },
  serverExternalPackages: ["@solana/web3.js"],
};

export default config;
