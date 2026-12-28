import { createContext, useContext } from "react";

/**
 * Model slug to catalog display name, for rows that render a model the user is not currently using
 * (such as a recorded model switch). Held in context so refreshing the catalog does not invalidate
 * every memoized transcript row.
 */
export const ModelNamesContext = createContext<ReadonlyMap<string, string>>(new Map());

/** One name can be a model of several providers, so each stands there alone and with its provider. */
export const modelNameKey = (slug: string, instanceId?: string): string => instanceId === undefined ? slug : `${instanceId}\0${slug}`;

/** With a provider only that one's model is meant. */
export function useModelName(): (slug: string, instanceId?: string) => string | undefined {
  const names = useContext(ModelNamesContext);
  return (slug, instanceId) => names.get(modelNameKey(slug, instanceId));
}
