import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  // The engine and DB layer are plain TypeScript in src/.
  turbopack: { root: __dirname },
  // Local databases, program builds and test data never ship in the server bundle.
  outputFileTracingExcludes: { "/*": ["data/**", "anchor/**", "eval/cache/**", "tests/**", "scripts/**", "docs/**"] },
  // Bundled, not loaded from node_modules at runtime: the external aliases do not resolve on Vercel.
  transpilePackages: ["@solana/web3.js", "@libsql/client"],
};

export default config;
