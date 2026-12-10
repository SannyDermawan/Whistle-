"use client";
import { useState } from "react";
import bs58 from "bs58";

type Provider = { connect: () => Promise<{ publicKey: { toString(): string } }>; signMessage: (m: Uint8Array, enc?: string) => Promise<{ signature: Uint8Array }> };

function message(nonce: string, wallet: string): string {
  return `Whistle: link this wallet to my Telegram account.\nWallet: ${wallet}\nNonce: ${nonce}\nThis signature costs nothing and moves no funds.`;
}

export function LinkWallet({ nonce }: { nonce: string }) {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "ok" | "err"; text?: string }>({ kind: "idle" });
  const run = async () => {
    const w = window as unknown as { phantom?: { solana?: Provider }; solana?: Provider; solflare?: Provider };
    const p = w.phantom?.solana ?? w.solana ?? w.solflare;
    if (!p) return setState({ kind: "err", text: "No Solana wallet found in this browser. Open the link inside Phantom or Solflare." });
    try {
      setState({ kind: "busy" });
      const { publicKey } = await p.connect();
      const wallet = publicKey.toString();
      const { signature } = await p.signMessage(new TextEncoder().encode(message(nonce, wallet)), "utf8");
      const r = await fetch("/api/link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nonce, wallet, signature: bs58.encode(signature) }) });
      const j = (await r.json()) as { error?: string };
      if (!r.ok) return setState({ kind: "err", text: j.error ?? "Failed." });
      setState({ kind: "ok", text: `Linked ${wallet.slice(0, 4)}…${wallet.slice(-4)}. You can close this page.` });
    } catch (e) {
      setState({ kind: "err", text: e instanceof Error ? e.message : "Cancelled." });
    }
  };
  return (
    <div className="stack">
      <pre className="code" style={{ margin: 0 }}>{message(nonce, "<your wallet>")}</pre>
      <div>
        <button className="btn" onClick={run} disabled={state.kind === "busy" || state.kind === "ok"}>
          {state.kind === "busy" ? "Waiting for wallet…" : "Connect and sign"}
        </button>
      </div>
      {state.text && <p className={state.kind === "err" ? "notice" : ""}>{state.text}</p>}
    </div>
  );
}
