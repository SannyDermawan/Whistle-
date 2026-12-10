import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Inter_Tight, JetBrains_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import "./motion.css";
import "./landing.css";
import { Mark } from "./_components/Mark";
import { ScrollProgress } from "./_components/motion/ScrollProgress";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", weight: ["600", "700", "800"] });
const sans = Inter_Tight({ subsets: ["latin"], variable: "--font-sans" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: { default: "Whistle · the AI referee for crypto price challenges", template: "%s · Whistle" },
  description:
    "Whistle turns a loose sentence in a Telegram group into exact rules, locks them on Solana, and settles them from CoinGecko onchain data with a public proof page.",
};

export const viewport: Viewport = { themeColor: "#f3efe6", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <ScrollProgress />
        <header className="nav">
          <div className="wrap">
            <Link href="/" className="brand" aria-label="Whistle home">
              <Mark />
              Whistle
            </Link>
            <nav className="nav-links">
              <Link href="/#how">How it works</Link>
              <Link href="/#rules" className="hide-sm">Rules</Link>
              <Link href="/docs" className="hide-sm">API</Link>
              <Link href="/pricing">Pricing</Link>
              <Link href="/status" className="hide-sm">Status</Link>
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer className="footer">
          <div className="wrap">
            <span>Whistle · free points only, no money changes hands between players.</span>
            <span>
              Price data by{" "}
              <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
                CoinGecko API
              </a>{" "}
              (GeckoTerminal onchain pools). Rules and verdict hashes on Solana.
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
