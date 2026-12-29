import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { SessionUpdateId } from "@t3tools/contracts/sessionUpdates";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { hostedSegment } from "./threadLinks.ts";

export const UPDATE_LINK_PROTOCOL = "t3-update";

const PREFIX = `${UPDATE_LINK_PROTOCOL}://v1/`;

export interface UpdateLink {
  readonly environmentId: EnvironmentId;
  /** The session that keeps the page. */
  readonly threadId: ThreadId;
  readonly pageId: SessionUpdateId;
}

const decodeLink = Schema.decodeUnknownOption(
  Schema.Struct({ environmentId: EnvironmentId, threadId: ThreadId, pageId: SessionUpdateId }),
);

/**
 * The address of an update page, for a Markdown link. It has a protocol of its own because readers
 * of `t3-thread://`, the phone apps among them, take all that follows the environment as a thread id.
 */
export const updateLinkHref = ({ environmentId, threadId, pageId }: UpdateLink): string =>
  PREFIX + [environmentId, threadId, pageId].map(hostedSegment).join("/");

/** The address as a Markdown link that shows `label`. */
export const formatUpdateLink = (link: UpdateLink, label: string): string =>
  `[${label.replace(/[[\]\\*_`~<&]/g, "\\$&")}](${updateLinkHref(link)})`;

export function parseUpdateLinkHref(href: string): UpdateLink | null {
  if (!href.startsWith(PREFIX)) return null;
  const segments = href.slice(PREFIX.length).split("/");
  if (segments.length !== 3) return null;
  try {
    const [environmentId, threadId, pageId] = segments.map(decodeURIComponent);
    return Option.getOrNull(decodeLink({ environmentId, threadId, pageId }));
  } catch {
    return null;
  }
}
