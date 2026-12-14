"use client";

import { useState } from "react";
import { copyText, highlight } from "./highlight";
import { Window } from "./ui";

/** A code block in window chrome with a copy button. */
export default function CodeWindow({ title, code }: { title: string; code: string }) {
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const copy = async () => {
    setCopied((await copyText(code)) ? "ok" : "fail");
    setTimeout(() => setCopied(null), 1800);
  };
  return (
    <Window
      title={title}
      right={
        <button type="button" onClick={copy} className="rounded-md px-2 py-1 text-[12px] leading-5 text-muted transition-colors hover:text-white">
          <span aria-live="polite">{copied === "ok" ? "Copied" : copied === "fail" ? "Copy failed" : "Copy"}</span>
        </button>
      }
    >
      <pre tabIndex={0} aria-label={title} className="overflow-x-auto px-5 pb-5 pt-1 font-mono text-[12.5px] leading-6 text-white/85">
        <code>
          {code.split("\n").map((l, i) => (
            <span key={i} className="block min-h-6 whitespace-pre">
              {highlight(l)}
            </span>
          ))}
        </code>
      </pre>
    </Window>
  );
}
