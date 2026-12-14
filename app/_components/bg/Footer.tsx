import Link from "next/link";
import { cluster, explorerAddress, programId } from "@/src/solana/client";
import { External, Logo, Pill } from "./ui";

type Col = { title: string; links: [string, string][] };

const REPO = "https://github.com/SannyDermawan/Whistle-";

function cols(bot: string): Col[] {
  return [
    {
      title: "Whistle",
      links: [
        ["Add to Telegram", bot],
        ["How it works", "/#how"],
        ["Recent calls", "/#recent"],
      ],
    },
    {
      title: "Product",
      links: [
        ["Claim", "/#claim"],
        ["Clarify", "/#clarify"],
        ["Lock", "/#lock"],
        ["Settle", "/#settle"],
        ["VAR review", "/#var"],
      ],
    },
    {
      title: "Developers",
      links: [
        ["API docs", "/docs"],
        ["Snippets", "/#developers"],
        ["Pricing", "/pricing"],
        ["Source code", REPO],
      ],
    },
    {
      title: "Trust",
      links: [
        ["Live status", "/status"],
        ["Rulebook", `${REPO}/blob/main/docs/RULES.md`],
        ["Evaluation", `${REPO}/blob/main/docs/EVAL.md`],
      ],
    },
    {
      title: "Data",
      links: [
        ["CoinGecko API", "https://www.coingecko.com/en/api"],
        ["GeckoTerminal", "https://www.geckoterminal.com/"],
        ["FAQ", "/#faq"],
      ],
    },
  ];
}

function FooterLink({ label, href }: { label: string; href: string }) {
  const cls = "inline-flex items-center gap-1.5 py-1 text-[14px] text-white/60 no-underline transition-colors duration-150 hover:text-white";
  if (href.startsWith("http")) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
        {label}
        <External className="opacity-60" />
      </a>
    );
  }
  if (href.includes("#")) {
    return (
      <a href={href} className={cls}>
        {label}
      </a>
    );
  }
  return (
    <Link href={href} className={cls}>
      {label}
    </Link>
  );
}

export default function Footer({ bot }: { bot: string }) {
  const pid = programId().toBase58();
  const net = cluster();
  const COLS = cols(bot);
  return (
    <footer className="hairline-t">
      <div className="mx-auto w-full max-w-[1280px] px-4 py-14 lg:px-6">
        <div className="grid gap-12 lg:grid-cols-[300px_1fr] lg:gap-0">
          <div className="flex flex-col gap-8 lg:border-r lg:border-dashed lg:border-line lg:pr-10">
            <div>
              <Logo size={26} />
              <p className="mt-3 text-[13px] text-muted">© 2026 Whistle · MIT licensed</p>
            </div>
            <div>
              <p className="text-[12px] text-muted">Price data</p>
              <a
                href="https://www.coingecko.com/en/api"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 text-[15px] font-medium text-white no-underline transition-opacity hover:opacity-80"
              >
                Data by CoinGecko API <External className="text-muted" />
              </a>
            </div>
            <div className="space-y-3">
              <p className="font-mono text-[12.5px] text-muted" translate="no">
                Solana {net} · {pid.slice(0, 4)}…{pid.slice(-4)}
              </p>
              <Pill href={explorerAddress(pid)} external size="sm">
                View program <External />
              </Pill>
            </div>
          </div>

          {/* desktop columns */}
          <div className="hidden grid-cols-5 gap-6 lg:grid lg:pl-10">
            {COLS.map((c) => (
              <div key={c.title}>
                <p className="mb-3 text-[14px] font-medium">{c.title}</p>
                <ul>
                  {c.links.map(([l, h]) => (
                    <li key={l}>
                      <FooterLink label={l} href={h} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* mobile accordions */}
          <div className="divide-y divide-line border-y border-line lg:hidden">
            {COLS.map((c) => (
              <details key={c.title} className="group py-1">
                <summary className="flex cursor-pointer list-none items-center justify-between py-3.5 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
                  {c.title}
                  <span aria-hidden className="text-muted transition-transform duration-200 group-open:rotate-45">
                    +
                  </span>
                </summary>
                <ul className="pb-3">
                  {c.links.map(([l, h]) => (
                    <li key={l}>
                      <FooterLink label={l} href={h} />
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </div>
        <p className="mt-12 max-w-2xl text-[12.5px] leading-5 text-muted">
          Whistle runs on Solana {net} with free points only: no money changes hands between players. It stores your Telegram ID, your username and the text of your
          challenges, nothing else. A language model helps read sentences and write explanations; it never decides a verdict.
        </p>
      </div>
    </footer>
  );
}
