import { describe, it, expect } from "vitest";
import { rulesCard, verdictCard, finalCard, esc } from "../src/bot/cards";
import { resolveTerms } from "../src/core/engine";
import { getRules } from "../src/core/rules";
import { narrateVerdict } from "../src/core/narrate";
import type { ChallengeRow } from "../src/agent/store";
import { D, flat, series, terms } from "./helpers";

const t = terms({ pools: [] });
const row = {
  id: "abc123def456",
  status: "OPEN",
  points: 25,
  terms_hash: null,
  lock_tx: null,
  decide_tx: null,
  final_tx: null,
} as unknown as ChallengeRow;

describe("telegram cards", () => {
  it("renders the rules card in both languages with the deadline in local time and UTC", () => {
    const en = rulesCard(row, t, "en");
    expect(en).toContain("Rules card");
    expect(en).toContain("20:00 WIB");
    expect(en).toContain("13:00 UTC");
    expect(en).toContain("25 each side");
    expect(rulesCard(row, t, "id")).toContain("Kartu aturan");
  });

  it("only contains tags Telegram accepts, for every claim kind", () => {
    for (const kind of ["above_at", "below_at", "touch_above", "touch_below"] as const)
      for (const lang of ["en", "id"] as const)
        expect(rulesCard(row, terms({ pools: [], kind }), lang).replace(/<\/?(b|i|code|a)( href="[^"]*")?>/g, "")).not.toMatch(/[<>]/);
  });

  it("escapes HTML from user-provided names", () => {
    expect(esc("<b>&")).toBe("&lt;b&gt;&amp;");
    const evil = terms({ challenger_tg: { tg_id: "1", username: "x<script>" } });
    expect(rulesCard(row, evil, "en")).not.toContain("<script>");
  });

  it("verdict card carries the attribution and the dispute window; never the words bet or wager", () => {
    const tt = terms({ pools: [series("A", null).pool, series("B", null).pool] });
    const v = resolveTerms(
      { terms: tt, primary: [series("A", flat(D - 3600, D, 0.00002871)), series("B", flat(D - 3600, D, 0.0000288))] },
      getRules("v1"),
    );
    const card = verdictCard({ ...row, status: "DECIDED" } as ChallengeRow, tt, { verdict: v, text: narrateVerdict(tt, v), explanation_source: "template" }, "en");
    expect(card).toContain("CoinGecko");
    expect(card).toContain("60 minutes");
    expect(card).toContain("@budi wins");
    expect(card.toLowerCase()).not.toMatch(/\b(bet|wager|gamble)\b/);
    const fin = finalCard({ ...row, status: "FINAL" } as ChallengeRow, tt, { outcome: v.outcome, text: "Final." }, "en");
    expect(fin).toContain("+25 points");
  });
});
