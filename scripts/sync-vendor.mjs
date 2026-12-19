// Usage: node scripts/sync-vendor.mjs <fork checkout> [tag or commit (default HEAD)] [upstream version]
// The upstream version (X.Y.Z) is required only when no fork release tag reaches the commit,
// e.g. an upstream sync branch rebuilt on the new upstream release.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { clientEntries, exportTarget, imports, packageName, vendorClosure, wholePackages } from "./vendor-closure.mjs";

const extension = fileURLToPath(new URL("../", import.meta.url));
const destination = join(extension, "vendor");
const checkout = resolve(process.argv[2] ?? (() => { throw new Error("Provide the fork checkout path."); })());
const git = (...args) => execFileSync("git", ["-C", checkout, ...args], { encoding: "utf8" }).trim();
const revision = process.argv[3] ?? "HEAD";
const commit = git("rev-parse", `${revision}^{commit}`);
const version = git("tag", "--points-at", commit).split("\n").find(tag => /^v\d+\.\d+\.\d+-rev\.\d+$/.test(tag))?.slice(1);
const upstreamOverride = process.argv[4];
if (upstreamOverride !== undefined && !/^\d+\.\d+\.\d+$/.test(upstreamOverride)) throw new Error(`Upstream version must be X.Y.Z, got ${upstreamOverride}.`);
let base = version;
if (!base) {
  try {
    base = execFileSync("git", ["-C", checkout, "describe", "--tags", "--match", "v[0-9]*-rev.*", "--abbrev=0", commit], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().slice(1);
  } catch {
    if (!upstreamOverride) throw new Error(`No fork release tag reaches ${commit}; pass its upstream version (X.Y.Z) as the third argument.`);
  }
}
if (base && !/^\d+\.\d+\.\d+-rev\.\d+$/.test(base)) throw new Error(`No fork release base for ${commit}.`);
const upstreamVersion = upstreamOverride ?? base.split("-rev.")[0];
const temporary = mkdtempSync(join(tmpdir(), "t3-vendor-"));
const source = join(temporary, "source");
const stage = join(temporary, "vendor");
const readJson = path => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
const sorted = object => Object.fromEntries(Object.entries(object).sort(([a], [b]) => a.localeCompare(b, "en")));
function sourceFiles(directory, pkg, prefix = "src") {
  return readdirSync(join(directory, prefix), { withFileTypes: true }).flatMap(entry => {
    const file = `${prefix}/${entry.name}`;
    if (entry.name === "__snapshots__" || entry.name === "node_modules" || /\.(test|bench)\.ts$/.test(entry.name)) return [];
    if (pkg === "shared" && (file === "src/testing" || file === "src/managedPolicyFile.ts")) return [];
    return entry.isDirectory() ? sourceFiles(directory, pkg, file) : [file];
  });
}
function readCatalog(path) {
  const section = readFileSync(path, "utf8").split(/^catalog:\s*$/m)[1]?.split(/^\S/m)[0];
  if (!section) throw new Error("Missing upstream pnpm catalog.");
  const catalog = {};
  for (const line of section.split("\n")) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const match = line.match(/^  ("[^"\n]+"|[^:\s]+):\s+([^\s#]+)\s*(?:#.*)?$/);
    if (!match) throw new Error(`Unsupported catalog entry: ${line}`);
    catalog[match[1].replace(/^"|"$/g, "")] = match[2].replace(/^"|"$/g, "");
  }
  return catalog;
}
try {
  mkdirSync(source);
  mkdirSync(stage);
  // Read the committed tree without modifying the fork checkout, even if it has moved on.
  const archive = execFileSync("git", ["-C", checkout, "archive", commit, "packages", "pnpm-workspace.yaml", "LICENSE"], { maxBuffer: 128 * 1024 * 1024 });
  execFileSync("tar", ["-xf", "-", "-C", source], { input: archive });
  const packages = join(source, "packages");
  const catalog = readCatalog(join(source, "pnpm-workspace.yaml"));
  const whole = new Map([...wholePackages].map(pkg => [pkg, sourceFiles(join(packages, pkg), pkg)]));
  const entries = new Set(clientEntries.filter(spec => existsSync(join(packages, packageName(spec).slice("@t3tools/".length), "package.json"))));
  for (const [pkg, files] of whole) for (const file of files) {
    for (const spec of imports(readFileSync(join(packages, pkg, file), "utf8"))) {
      if (spec.startsWith("@t3tools/") && !wholePackages.has(packageName(spec).slice("@t3tools/".length))) entries.add(spec);
    }
  }
  const { byPackage } = vendorClosure(packages, entries);
  const all = new Map([...whole, ...byPackage]);
  const oldDependencies = new Set();
  for (const entry of readdirSync(destination, { withFileTypes: true })) {
    const manifest = join(destination, entry.name, "package.json");
    if (entry.isDirectory() && existsSync(manifest)) {
      for (const name of Object.keys(readJson(manifest).dependencies ?? {})) oldDependencies.add(name);
    }
  }
  const external = new Map();
  for (const [pkg, files] of all) {
    const upstream = join(packages, pkg);
    const manifest = readJson(join(upstream, "package.json"));
    const target = join(stage, pkg);
    const fileSet = new Set(files);
    const usedPackages = new Set();
    for (const file of files) {
      const output = join(target, file);
      mkdirSync(dirname(output), { recursive: true });
      cpSync(join(upstream, file), output);
      for (const spec of imports(readFileSync(output, "utf8"))) if (!spec.startsWith(".")) usedPackages.add(packageName(spec));
    }
    const exports = Object.fromEntries(Object.entries(manifest.exports ?? {}).filter(([, entry]) => fileSet.has(exportTarget(entry)?.replace(/^\.\//, ""))));
    if (pkg === "client-runtime") for (const [key, file] of Object.entries({
      "./rpc/session": "rpc/session", "./rpc/http": "rpc/http", "./connection/model": "connection/model",
      "./state/server-config-projection": "state/serverConfigProjection", "./state/thread-tag-filter": "state/threadTagFilter",
    })) {
      const path = `./src/${file}.ts`;
      if (!fileSet.has(path.slice(2))) throw new Error(`Missing adapter export ${path}`);
      exports[key] ??= { types: path, default: path };
    }
    const dependencies = {};
    for (const [name, range] of Object.entries(manifest.dependencies ?? {})) {
      if ((pkg === "shared" && name === "ffi-rs") || (!wholePackages.has(pkg) && !usedPackages.has(name))) continue;
      const resolved = range === "catalog:" ? catalog[name] : range;
      if (!resolved) throw new Error(`Missing catalog version for ${name}`);
      if (name.startsWith("@t3tools/") && !all.has(name.slice("@t3tools/".length))) throw new Error(`Missing vendored dependency ${name}`);
      dependencies[name] = resolved;
      if (!name.startsWith("@t3tools/")) external.set(name, resolved);
    }
    writeJson(join(target, "package.json"), { name: manifest.name, private: true, type: manifest.type, exports, dependencies: sorted(dependencies) });
  }
  execFileSync("git", ["apply", "--unsafe-paths", join(extension, "scripts/vendor-patches/extension-adapters.patch")], { cwd: stage, stdio: "inherit" });
  // Only generated package directories are replaced. Preserve documentation and other licenses.
  for (const entry of readdirSync(destination, { withFileTypes: true })) {
    if (entry.isDirectory() && existsSync(join(destination, entry.name, "package.json"))) rmSync(join(destination, entry.name), { recursive: true });
  }
  for (const pkg of all.keys()) cpSync(join(stage, pkg), join(destination, pkg), { recursive: true });
  cpSync(join(source, "LICENSE"), join(destination, "LICENSE.t3code"));
  writeJson(join(destination, "VERSION.json"), { commit, ...(version ? { version, released: true } : { ...(base ? { base } : {}), released: false }), upstreamVersion });
  console.log(`Synced ${all.size} packages from ${version ?? `unreleased source based on ${base ?? `upstream ${upstreamVersion}`}`} (${commit}).`);
  console.log("New external runtime dependencies:", [...external].filter(([name]) => !oldDependencies.has(name)).map(([name, range]) => `${name}@${range}`).join(", ") || "none");
  console.log(`Effect version: ${catalog.effect}`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
