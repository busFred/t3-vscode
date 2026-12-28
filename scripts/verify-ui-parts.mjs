/** All of verify-ui.mjs, its parts at the same time: about a minute instead of four. Fails when one part fails. */
import { spawn } from "node:child_process";
import { mkdirSync, createWriteStream, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// verify-ui.mjs refuses another number than it has, so no part is left out.
const parts = 7, evidence = process.env.T3_VSCODE_UI_EVIDENCE ?? "/tmp/t3-vscode-ui";
mkdirSync(evidence, { recursive: true });
const codes = await Promise.all(Array.from({ length: parts }, (_, at) => new Promise((resolve) => {
  const name = `${at + 1}/${parts}`, log = `${evidence}/part-${at + 1}.log`, out = createWriteStream(log), started = Date.now();
  const child = spawn(process.execPath, [fileURLToPath(new URL("./verify-ui.mjs", import.meta.url))], { env: { ...process.env, T3_VSCODE_UI_PART: name, T3_VSCODE_UI_EVIDENCE: evidence }, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.pipe(out, { end: false }); child.stderr.pipe(out, { end: false });
  child.on("close", (code, signal) => out.end(() => {
    console.log(`part ${name}: exit ${code ?? signal} after ${Math.round((Date.now() - started) / 1000)} s, ${log}`);
    if (code !== 0) console.log(readFileSync(log, "utf8").split("\n").slice(-25).join("\n")); resolve(code ?? 1);
  }));
})));
process.exitCode = codes.some(Boolean) ? 1 : 0;
