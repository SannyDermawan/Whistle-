/** Network defaults shared by every entry point (agent, scripts, web routes). */
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";

// Slow links time out on Node's default 250 ms per-address connect attempt.
setDefaultAutoSelectFamilyAttemptTimeout(3000);
