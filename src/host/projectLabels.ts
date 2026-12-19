interface ProjectLabelSource {
  readonly title: string;
  readonly workspaceRoot: string;
  readonly hasCustomTitle?: boolean | null | undefined;
  readonly isScratch?: boolean | null | undefined;
  readonly repositoryIdentity?: { readonly owner?: string | null | undefined; readonly name?: string | null | undefined; readonly rootPath?: string | null | undefined } | null | undefined;
}

export function repositoryProjectLabels<T extends ProjectLabelSource>(projects: ReadonlyArray<T>): ReadonlyArray<string> {
  const owners = new Map<string, Set<string>>();
  for (const { repositoryIdentity: identity } of projects) {
    if (!identity?.owner || !identity.name) continue;
    const name = identity.name.toLowerCase();
    const set = owners.get(name) ?? new Set<string>();
    set.add(identity.owner.toLowerCase());
    owners.set(name, set);
  }
  return projects.map((project) => {
    const identity = project.repositoryIdentity;
    if (!identity?.owner || !identity.name || project.hasCustomTitle || project.isScratch) return project.title;
    if (identity.rootPath && project.workspaceRoot.replace(/[\\/]+$/, "").toLowerCase() !== identity.rootPath.replace(/[\\/]+$/, "").toLowerCase()) return project.title;
    const full = `${identity.owner}/${identity.name}`;
    if (![full.toLowerCase(), identity.name.toLowerCase()].includes(project.title.toLowerCase())) return project.title;
    return (owners.get(identity.name.toLowerCase())?.size ?? 0) > 1 ? full : identity.name;
  });
}
