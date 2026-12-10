import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { leaderboard } from "@/src/agent/points";
import { groupBoard, recentChallenges } from "@/src/web/data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Leaderboard" };

export default async function Board({ params }: { params: Promise<{ chatId: string }> }) {
  const { chatId } = await params;
  const g = await groupBoard(chatId);
  if (!g) notFound();
  const rows = await leaderboard(chatId, 50);
  const recent = await recentChallenges(12, chatId);
  return (
    <div className="wrap">
      <div className="page-head">
        <div className="eyebrow">Leaderboard · free points</div>
        <h1 style={{ marginTop: 8 }}>{g.title ?? "Group"}</h1>
      </div>
      <div className="grid2" style={{ alignItems: "start" }}>
        <section className="sheet">
          <div className="scroll-x">
            <table className="t">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Player</th>
                  <th className="num">Points</th>
                  <th className="num">W–L</th>
                  <th className="num">NC</th>
                  <th className="num">Accuracy</th>
                  <th className="num">Streak</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="muted">No settled challenges yet.</td>
                  </tr>
                )}
                {rows.map((r, i) => (
                  <tr key={r.tg_id}>
                    <td className="mono">{i + 1}</td>
                    <td>{r.username ? "@" + r.username : "anon"}</td>
                    <td className="num"><b>{r.points}</b></td>
                    <td className="num">{r.wins}–{r.losses}</td>
                    <td className="num">{r.no_contests}</td>
                    <td className="num">{r.accuracy === null ? "—" : Math.round(r.accuracy * 100) + "%"}</td>
                    <td className="num">{r.streak}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="sheet">
          {recent.map((c) => (
            <Link key={c.id} href={`/c/${c.id}`} className="list-row">
              <span className="c">{c.claim}</span>
              <span className="mono small muted">{c.status}</span>
            </Link>
          ))}
          {recent.length === 0 && <p className="box muted">No challenges yet.</p>}
        </section>
      </div>
    </div>
  );
}
