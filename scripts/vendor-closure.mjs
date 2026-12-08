// Usage: LIST=1 node scripts/vendor-closure.mjs <upstreamPackagesDir> <entry>...
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve, relative } from "node:path";
import { pathToFileURL } from "node:url";

export const wholePackages = new Set(["contracts", "shared", "client-runtime"]);
export const clientEntries = [
  ...["core", "acp-registry", "cursor", "fx", "grok", "kiro", "muse", "opencode", "pi"].map(p => `@t3tools/provider-${p}/client`),
  "@t3tools/provider-core/modelShortName",
  "@t3tools/source-control-definitions/registry",
  "@t3tools/secret-provider-definitions/registry",
  "@t3tools/source-control-core/shared/definition",
  "@t3tools/source-control-core/shared/threadPullRequests",
  "@t3tools/issue-tracker-linear/shared/issueUrl",
];

export function imports(source) {
  return Array.from(source.matchAll(/(?:import|export)\s[^;]*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|(?:^|\n)\s*import\s+["']([^"']+)["']/g), m => m[1] ?? m[2] ?? m[3]);
}

export function packageName(spec) {
  return spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");
}

export function exportTarget(entry) {
  return typeof entry === "string" ? entry : entry?.default ?? entry?.import ?? entry?.types;
}

export function vendorClosure(root, entries) {
  const files = new Set(), external = new Set(), queue = [];
  function resolveSpec(spec) {
    const match = spec.match(/^@t3tools\/([^/]+)(\/.*)?$/);
    if (!match) throw new Error(`Invalid workspace import ${spec}`);
    const [, pkg, sub] = match;
    if (wholePackages.has(pkg)) return;
    const manifest = JSON.parse(readFileSync(resolve(root, pkg, "package.json"), "utf8"));
    const target = exportTarget(manifest.exports?.["." + (sub ?? "")]);
    if (!target) throw new Error(`No export ${spec}`);
    queue.push(resolve(root, pkg, target));
  }
  function resolveRelative(from, spec) {
    const base = resolve(dirname(from), spec);
    for (const candidate of [base, base.replace(/\.js$/, ".ts"), base + ".ts", base + "/index.ts"]) {
      if (existsSync(candidate) && candidate.endsWith(".ts")) return candidate;
    }
    throw new Error(`Cannot resolve ${spec} from ${from}`);
  }
  for (const entry of entries) resolveSpec(entry);
  while (queue.length) {
    const file = queue.pop();
    if (files.has(file)) continue;
    files.add(file);
    for (const spec of imports(readFileSync(file, "utf8"))) {
      if (spec.startsWith(".")) queue.push(resolveRelative(file, spec));
      else if (spec.startsWith("@t3tools/")) resolveSpec(spec);
      else external.add(packageName(spec));
    }
  }
  const byPackage = new Map();
  for (const file of [...files].sort()) {
    const [pkg, ...parts] = relative(root, file).split(/[/\\]/);
    if (!byPackage.has(pkg)) byPackage.set(pkg, []);
    byPackage.get(pkg).push(parts.join("/"));
  }
  return { byPackage, external };
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { byPackage, external } = vendorClosure(process.argv[2], process.argv.slice(3));
  for (const [pkg, files] of byPackage) {
    console.log(`${pkg} files=${files.length}`);
    if (process.env.LIST) for (const file of files) console.log(`${pkg}/${file}`);
  }
  console.log("external:", [...external].sort().join(" "));
}
