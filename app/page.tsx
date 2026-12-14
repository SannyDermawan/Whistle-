import evalResults from "@/eval/results.json";
import { recentChallenges, getProof, getStatus } from "@/src/web/data";
import { explorerAddress } from "@/src/solana/client";
import { getRules, CURRENT_RULE_VERSION } from "@/src/core/rules";
import { claimText } from "@/src/core/terms";
import { fmtUsd } from "@/src/core/explain";
import { botLink } from "./_components/links";
import Hero from "./_components/bg/Hero";
import BelowFold from "./_components/bg/BelowFold";
import Bento from "./_components/bg/Bento";
import Showcase from "./_components/bg/Showcase";
import HowItWorks from "./_components/bg/HowItWorks";
import Developers from "./_components/bg/Developers";
import Stats, { type StatItem } from "./_components/bg/Stats";
import { Built, Closer, Faq, GetStarted, Pricing, Recent, type RecentRow } from "./_components/bg/Sections";
import type { RealVerdict } from "./_components/bg/demos";

export const dynamic = "force-dynamic";

const REPO = "https://github.com/SannyDermawan/Whistle-";

/** Real numbers from the last `npm run eval`, not marketing copy. */
function evalStats(): { hist: [number, number]; amb: [number, number]; man: [number, number] } | null {
  try {
    const r = evalResults as unknown as { historical: { agree: number; cases: number }; ambiguous: { exact: number; total: number }; manipulation?: unknown };
    const man = Array.isArray(r.manipulation) ? (r.manipulation as Array<{ ok: boolean }>) : [];
    return { hist: [r.historical.agree, r.historical.cases], amb: [r.ambiguous.exact, r.ambiguous.total], man: [man.filter((m) => m.ok).length, man.length] };
  } catch {
    return null;
  }
}

const OUT: Record<string, { label: string; tone: RecentRow["tone"] }> = {
  WIN_A: { label: "Claim held", tone: "win" },
  WIN_B: { label: "Claim failed", tone: "win" },
  NO_CONTEST: { label: "No contest", tone: "red" },
};

export default async function Home() {
  const r = getRules(CURRENT_RULE_VERSION);
  const bot = botLink();
  const [recent, st] = await Promise.all([recentChallenges(8), getStatus()]);
  const pick = recent.find((c) => c.status === "FINAL" && c.outcome && c.outcome !== "NO_CONTEST") ?? recent.find((c) => c.status === "FINAL") ?? recent[0];
  const live = pick ? await getProof(pick.id) : null;
  const ev = evalStats();
  const settled = st.counts.FINAL ?? 0;
  const proofHref = live ? `/c/${live.row.id}` : "#recent";
  const explorer = explorerAddress(st.programId);

  // The Settle panel shows the latest real verdict, numbers straight from the stored verdict.
  const lt = live?.terms;
  const lv = live?.verdict?.verdict;
  const out = live?.final?.outcome ?? lv?.outcome;
  const real: RealVerdict =
    live && lt && lv
      ? {
          claim: claimText(lt),
          href: `/c/${live.row.id}`,
          outcome: out ? OUT[out]?.label ?? out : "In play",
          tone: out === "NO_CONTEST" ? "red" : "win",
          rows: [
            ...(lt.threshold ? ([["Price to beat", fmtUsd(Number(lt.threshold))]] as [string, string][]) : []),
            ["At the deadline", lv.end?.p !== undefined ? fmtUsd(lv.end.p) : "—"],
            ["Pools", lv.end ? `${lv.end.valid_pools} of ${lv.end.pools.length} valid` : `${lt.pools.length} fixed`],
            ["Spread", lv.end?.spread_pct !== undefined ? `${lv.end.spread_pct.toFixed(2)}% (limit ${r.max_pool_spread_pct}%)` : "—"],
            ["Verdict hash", live.row.decide_tx ? `on Solana ${st.cluster}` : "stored, chain write pending"],
          ],
        }
      : null;

  const rows: RecentRow[] = recent.slice(0, 5).map((c) => {
    const o = c.outcome ? OUT[c.outcome] : null;
    return { id: c.id, token: c.token, claim: c.claim, label: o?.label ?? (c.status === "LOCKED" ? "In play" : c.status.toLowerCase()), tone: o?.tone ?? "wait" };
  });

  const stats: StatItem[] = [
    { value: settled, caption: `Challenges settled on Solana ${st.cluster}, each with a public proof page` },
    ...(ev
      ? ([
          { value: (ev.hist[0] / ev.hist[1]) * 100, decimals: 1, suffix: "%", caption: `of ${ev.hist[1]} past challenges matched CoinGecko's aggregated price. The ${ev.hist[1] - ev.hist[0]} misses are in the eval report.` },
          { value: ev.amb[0], of: ev.amb[1], caption: "Vague sentences that got exactly the right questions" },
          { value: ev.man[0], of: ev.man[1], caption: "Pool manipulation cases caught: fake and untrusted pools are left out" },
        ] as StatItem[])
      : []),
  ];

  return (
    <>
      <Hero bot={bot} cluster={st.cluster} settled={settled} proofHref={proofHref} />
      <BelowFold>
        <Bento cluster={st.cluster} explorer={explorer} rulesHref={`${REPO}/blob/main/docs/RULES.md`} />
        <Showcase
          real={real}
          rules={{ windowMin: r.window_min, disputeMin: r.dispute_window_min, maxPools: r.max_pools, tolerancePct: r.dispute_tolerance_pct }}
        />
        <HowItWorks bot={bot} />
        <Developers cluster={st.cluster} programId={st.programId} />
        <Stats items={stats} />
        <Recent rows={rows} windowMin={r.window_min} disputeMin={r.dispute_window_min} />
        <Built explorer={explorer} repo={REPO} />
        <Pricing />
        <GetStarted bot={bot} />
        <Faq />
        <Closer bot={bot} cluster={st.cluster} />
      </BelowFold>
    </>
  );
}
