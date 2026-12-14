#!/usr/bin/env bash
# Lighthouse mobile against a production build. Usage: bash scripts/design/lh.sh <out-dir> "" docs pricing
set -e
OUT=$1; shift
export CHROME_PATH="${CHROME_PATH:-C:/Program Files/Google/Chrome/Application/chrome.exe}"
node node_modules/next/dist/bin/next start -p 3100 > "$OUT/start.log" 2>&1 & SP=$!
trap 'kill $SP' EXIT
until curl -s -o /dev/null http://localhost:3100/pricing; do sleep 1; done
i=0
for u in "$@"; do i=$((i+1)); npx -y lighthouse "http://localhost:3100/$u" --quiet --chrome-flags="--headless=new" --output=json --output-path="$OUT/lh$i.json" >/dev/null 2>&1 || true
node -e '
const r=JSON.parse(require("fs").readFileSync(process.argv[1])),a=r.audits;
console.log("/"+process.argv[2],Object.values(r.categories).map(c=>c.id+" "+Math.round(c.score*100)).join(", "),"| LCP",a["largest-contentful-paint"].displayValue,"TBT",a["total-blocking-time"].displayValue,"CLS",a["cumulative-layout-shift"].displayValue);
for(const c of ["accessibility","best-practices"])for(const k of r.categories[c].auditRefs)if(a[k.id].score===0&&k.weight)console.log("   FAIL",k.id,(a[k.id].details?.items||[]).slice(0,4).map(x=>x.node?.snippet?.slice(0,130)||x.description))' "$OUT/lh$i.json" "$u"
done
