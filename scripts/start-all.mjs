// Production entry: the web server and the agent loop side by side. Either dying stops both,
// so the host (Docker, systemd, Railway...) restarts a clean pair. State is in SQLite.
import { spawn } from "node:child_process";

const port = process.env.PORT || "3000";
const procs = [
  spawn("npx", ["next", "start", "-p", port], { stdio: "inherit", shell: process.platform === "win32" }),
  spawn("npx", ["tsx", "src/agent/main.ts"], { stdio: "inherit", shell: process.platform === "win32" }),
];
let stopping = false;
const stop = (code) => {
  if (stopping) return;
  stopping = true;
  for (const p of procs) p.kill("SIGTERM");
  setTimeout(() => process.exit(code ?? 0), 1500);
};
for (const p of procs) p.on("exit", (c) => stop(c ?? 1));
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
