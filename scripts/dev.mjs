import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const npmCli = process.env.npm_execpath;
if (!npmCli) {
  console.error("Start with npm run dev.");
  process.exit(1);
}
const children = ["server", "client"].map((dir) => {
  const proc = spawn(process.execPath, [npmCli, "--prefix", dir, "run", "dev"], { cwd, stdio: "inherit", env: process.env });
  proc.on("error", (err) => {
    console.error(dir + ": " + err.message);
    stop(1);
  });
  proc.on("exit", (code, signal) => {
    if (!stopping) {
      console.error(dir + " stopped (" + (code ?? signal) + ")");
      stop(code || 1);
    }
  });
  return proc;
});
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const proc of children) {
    if (proc.exitCode === null && proc.signalCode === null) {
      try { proc.kill("SIGTERM"); } catch {}
    }
  }
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
