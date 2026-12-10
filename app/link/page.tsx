import type { Metadata } from "next";
import { LinkWallet } from "./LinkWallet";

export const metadata: Metadata = { title: "Link wallet" };

export default async function Page({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  const { n } = await searchParams;
  return (
    <div className="wrap narrow">
      <div className="page-head">
        <div className="eyebrow">Wallet</div>
        <h1 style={{ marginTop: 8 }}>Link a Solana wallet</h1>
        <p className="muted" style={{ marginTop: 10 }}>
          You sign a short text message. No transaction, no fee, nothing leaves the wallet. Linking is only needed to receive community contest prizes.
        </p>
      </div>
      <section className="sheet box">{n ? <LinkWallet nonce={n} /> : <p>Open this page from the link the bot sends after <code>/link</code>.</p>}</section>
    </div>
  );
}
