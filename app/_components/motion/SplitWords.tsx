import { Fragment, type ReactNode } from "react";

/** Each word comes into focus in turn. Pass strings; an element child is one unit. */
export function SplitWords({ parts }: { parts: Array<string | ReactNode> }) {
  let i = 0;
  return (
    <>
      {parts.map((p, k) =>
        typeof p === "string" ? (
          <Fragment key={k}>
            {p.split(/(\s+)/).map((w, j) => (/^\s+$/.test(w) || !w ? w : <span key={j} className="sw" style={{ ["--i" as string]: i++ }}>{w}</span>))}
          </Fragment>
        ) : (
          <span key={k} className="sw" style={{ ["--i" as string]: i++ }}>{p}</span>
        ),
      )}
    </>
  );
}
