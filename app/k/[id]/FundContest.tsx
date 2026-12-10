"use client";
import { useState } from "react";
import { Transaction } from "@solana/web3.js";

type Provider = {
  connect: () => Promise<{ publicKey: { toString(): string } }>;
  signAndSendTransaction: (tx: Transaction) => Promise<{ signature: string }>;
};

export function FundContest({ id, prize }: { id: string; prize: string }) {
  const [s, setS] = useState<{ kind: "idle" | "busy" | "ok" | "err"; text?: string }>({ kind: "idle" });
  const run = async () => {
    const w = window as unknown as { phantom?: { solana?: Provider }; solana?: Provider; solflare?: Provider };
    const p = w.phantom?.solana ?? w.solana ?? w.solflare;
    if (!p) return setS({ kind: "err", text: "No Solana wallet found. Open this page in Phantom or Solflare." });
    try {
      setS({ kind: "busy", text: "Connecting…" });
      const { publicKey } = await p.connect();
      const r = await fetch(`/api/contests/${id}/fund-tx?wallet=${publicKey.toString()}`);
      const j = (await r.json()) as { tx?: string; error?: string };
      if (!j.tx) return setS({ kind: "err", text: j.error ?? "Could not build the transaction." });
      setS({ kind: "busy", text: "Approve the deposit in your wallet…" });
      const tx = Transaction.from(Uint8Array.from(atob(j.tx), (c) => c.charCodeAt(0)));
      const { signature } = await p.signAndSendTransaction(tx);
      setS({ kind: "busy", text: "Waiting for Solana to confirm…" });
      for (let i = 0; i < 20; i++) {
        await new Promise((res) => setTimeout(res, 2500));
        const f = await fetch(`/api/contests/${id}/funded`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signature }) });
        if (f.ok) {
          setS({ kind: "ok", text: "Prize escrowed. Entries are open in the group." });
          setTimeout(() => location.reload(), 1200);
          return;
        }
      }
      setS({ kind: "err", text: "Sent, but not confirmed yet. Whistle keeps checking; refresh in a minute." });
    } catch (e) {
      setS({ kind: "err", text: e instanceof Error ? e.message : "Cancelled." });
    }
  };
  return (
    <div className="stack">
      <button className="btn" onClick={run} disabled={s.kind === "busy" || s.kind === "ok"}>
        {s.kind === "busy" ? "Working…" : `Deposit ${prize} into escrow`}
      </button>
      {s.text && <p className={s.kind === "err" ? "notice" : "small muted"}>{s.text}</p>}
    </div>
  );
}
