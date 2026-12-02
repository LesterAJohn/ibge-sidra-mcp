import { execFileSync } from "node:child_process";

try {
  execFileSync("git", ["rev-parse", "--show-toplevel"], { stdio: "ignore" });
} catch {
  console.error("Initialize or enter the repository Git checkout before installing hooks.");
  process.exitCode = 1;
}

if (process.exitCode !== 1) {
  execFileSync("git", ["config", "core.hooksPath", ".githooks"], { stdio: "inherit" });
  console.log("Installed repository pre-push checks from .githooks.");
}
