import type { AwayProject, ProjectRow } from "./workspaceProjects.js";
import { projectKeyOf } from "./workspaceProjects.js";

export interface CopySource {
  readonly name: string;
  readonly url: string;
  /** Where it comes from, for people: a hoster's name or the address. */
  readonly from: string;
}
export interface NoCopy { readonly name: string; readonly reason: string }
const HOSTS: Readonly<Record<string, string>> = { "github.com": "GitHub", "gitlab.com": "GitLab", "bitbucket.org": "Bitbucket", "dev.azure.com": "Azure DevOps" };
/** The address without a sign-in that may stand in it. */
export function sourceName(url: string): string {
  const host = /^(?:[a-z+]+:\/\/)?(?:[^@/\s]+@)?([^:/\s]+)/i.exec(url.trim())?.[1]?.toLowerCase() ?? url;
  return HOSTS[host] ?? host;
}
/** The projects of a workspace this computer lacks: those it can get, and those it cannot, with the reason. */
export function missingCopies(absent: ReadonlyArray<ProjectRow>, away: ReadonlyArray<AwayProject>): { readonly sources: ReadonlyArray<CopySource>; readonly without: ReadonlyArray<NoCopy> } {
  const sources: CopySource[] = [], without: NoCopy[] = [];
  const add = (name: string, key: string, url: string | undefined) => {
    if (key.includes("//")) without.push({ name, reason: "it is a folder inside a repository; add it in T3 Code" });
    else if (url) sources.push({ name, url, from: sourceName(url) });
    else without.push({ name, reason: "it has no repository to copy" });
  };
  for (const row of absent) {
    const project = row.projects.find((entry) => entry.repositoryIdentity?.locator.remoteUrl);
    add(row.name, project ? projectKeyOf(project) : row.away.find(({ key }) => !key.startsWith("folder/"))?.key ?? "", project?.repositoryIdentity?.locator.remoteUrl);
  }
  for (const project of away) {
    // Its machine is off, so only the key says where the repository is: `host/owner/name`.
    const key = project.keys.find((entry) => !entry.startsWith("folder/")) ?? "";
    add(project.name, key, /^[a-z0-9.-]+\.[a-z]{2,}(\/[\w.~-]+){2,}$/i.test(key) ? `https://${key}` : undefined);
  }
  return { sources, without };
}
