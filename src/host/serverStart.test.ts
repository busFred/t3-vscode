import test from "node:test";
import assert from "node:assert/strict";
import { HostState } from "./hostState.js";
import type { PairingCommandRuntime } from "./pairing.js";
import { DESKTOP_APP_LINK, startT3, type StartOutcome } from "./serverStart.js";
import { credentials, FakeTransport, server } from "./testing/fakeTransport.js";

function fixture(status: string | Error) {
  const commands: string[] = [], links: string[] = [];
  const runtime: PairingCommandRuntime = {
    resolve: async (command, args) => ({ command, args: [...args], shell: false }),
    shell: async () => { throw new Error("not a batch launcher"); },
    direct: async (_command, args) => {
      commands.push(args.slice(0, 2).join(" "));
      if (args[1] === "status" && status instanceof Error) throw status;
      return { stdout: args[1] === "status" ? status as string : "Started the T3 Code service." };
    },
  };
  return { commands, links, runtime, openApp: async (link: string) => { links.push(link); return true; } };
}

test("Start uses the background service only when it serves this T3 home", async () => {
  const own = fixture('note\n{"installed":true,"running":false}');
  assert.equal(await startT3({ home: "/home/a/.t3", ...own }), "service");
  assert.deepEqual([own.commands, own.links], [["service status", "service start"], []]);
  for (const status of ['{"installed":true,"otherBaseDir":"/home/a/.t3"}', '{"installed":false}', "Unknown command", new Error("ENOENT")]) {
    const other = fixture(status);
    assert.equal(await startT3({ home: "/tmp/isolated", ...other }), "app");
    assert.deepEqual([other.commands, other.links], [["service status"], [DESKTOP_APP_LINK]]);
    assert.equal(await startT3({ home: "/tmp/isolated", ...other, openApp: null }), "unavailable");
  }
});

test("Start connects once the server answers, starts it once, and says so when it cannot", async t => {
  const absent = { ok: false as const, reason: "Server stopped.", problem: { kind: "server-stopped" as const } };
  let running = false, starts = 0, outcome: StartOutcome = "unavailable";
  const client = new FakeTransport();
  const host = new HostState({ home: "/tmp/fake-t3-start-test", credentials, startCheckMs: 1,
    discover: async () => running ? { ok: true, server } : absent,
    startServer: async () => { starts += 1; if (outcome !== "unavailable") setTimeout(() => { running = true; }, 10); return outcome; } }, client);
  t.after(() => host.dispose());
  await host.start();
  assert.equal(host.snapshot().connectionSetup?.canStart, true);
  await assert.rejects(host.startServer(), /could not be started from here/);
  assert.equal(host.snapshot().connectionSetup?.starting, undefined);
  outcome = "service"; starts = 0;
  const first = host.startServer();
  assert.equal(host.snapshot().connectionSetup?.starting, true);
  await Promise.all([first, host.startServer()]);
  assert.equal(starts, 1);
  assert.equal(host.snapshot().phase, "ready");
});
