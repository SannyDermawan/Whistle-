import { Fragment, type ReactNode } from "react";

const KEYWORDS = /^(curl|const|let|import|from|await|async|new|console|return|POST|GET|npx|tsx|fetch)$/;

/** Tiny token colouring for the short snippets on the landing page. Not a real parser. */
export function highlight(line: string): ReactNode {
  const trimmed = line.trimStart();
  if (trimmed.startsWith("//") || trimmed.startsWith("#")) return <span className="tok-c">{line}</span>;
  const parts = line.split(/("[^"]*"|'[^']*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]+\b)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (/^["']/.test(p)) return <span key={i} className="tok-s">{p}</span>;
        if (/^\d/.test(p)) return <span key={i} className="tok-s">{p}</span>;
        if (KEYWORDS.test(p)) return <span key={i} className="tok-k">{p}</span>;
        if (/^(resolve|get_verdict|whistle)$/.test(p)) return <span key={i} className="tok-f">{p}</span>;
        return <Fragment key={i}>{p}</Fragment>;
      })}
    </>
  );
}

/** Copies text. Falls back to a hidden textarea when the Clipboard API is blocked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
