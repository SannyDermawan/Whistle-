import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { explorerAddress, programId } from "@/src/solana/client";
import { botLink } from "./_components/links";
import Navbar from "./_components/bg/Navbar";
import Footer from "./_components/bg/Footer";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist-sans", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Whistle · the AI referee for crypto price challenges", template: "%s · Whistle" },
  description:
    "Whistle turns a loose sentence in a Telegram group into exact rules, locks them on Solana, and settles them from CoinGecko onchain data with a public proof page.",
};

export const viewport: Viewport = { themeColor: "#0a0a0a", colorScheme: "dark", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const bot = botLink();
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-dvh bg-bg text-fg antialiased">
        <a href="#main" className="skip">
          Skip to content
        </a>
        <Navbar bot={bot} explorer={explorerAddress(programId().toBase58())} />
        <main id="main" className="pt-16">{children}</main>
        <Footer bot={bot} />
      </body>
    </html>
  );
}
