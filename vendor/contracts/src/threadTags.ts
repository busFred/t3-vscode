import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";

/** Tags match by exact spelling and case after trimming. */
export const ThreadTag = TrimmedNonEmptyString.check(
  Schema.isMaxLength(64),
  Schema.makeFilter((value) =>
    /[\p{Cc}]/u.test(value) ? "A thread tag must be a single line of text." : true,
  ),
);
export type ThreadTag = typeof ThreadTag.Type;

/** Tags read back from storage or a peer. Lenient so a later tag rule never fails a whole thread. */
export const StoredThreadTags = Schema.Array(Schema.String).pipe(
  Schema.catchDecoding(() => Effect.succeedSome([])),
);

const SECTION_TAG_PREFIX = "section:";

/**
 * Where a thread stands among the sections under a session. The session that owns a key's sections
 * has the key alone; a thread listed in one has the section's name too. A thread has at most one,
 * so an owner is never itself in a section.
 */
export const ThreadSection = Schema.Struct({
  key: TrimmedNonEmptyString,
  name: Schema.optional(TrimmedNonEmptyString),
}).check(
  Schema.makeFilter(({ key, name }) =>
    key.includes("/")
      ? "A section key cannot contain a slash."
      : isThreadTag(sectionTag({ key, name }))
        ? true
        : "A section key and name must be a single line, at most 55 characters together.",
  ),
);
export type ThreadSection = typeof ThreadSection.Type;

const isThreadTag = Schema.is(ThreadTag);

// `section:<key>` on the owner, `section:<key>/<name>` on a thread in one of its sections.
const sectionTag = ({ key, name }: ThreadSection): ThreadTag =>
  `${SECTION_TAG_PREFIX}${key}${name === undefined ? "" : `/${name}`}` as ThreadTag;

const isSectionTag = (tag: string) => tag.startsWith(SECTION_TAG_PREFIX);

/** The newest label wins, so a change that adds one before dropping the last never blinks. */
export function threadSectionOf(tags: ReadonlyArray<string> | undefined): ThreadSection | null {
  const tag = tags?.findLast(isSectionTag);
  if (tag === undefined) return null;
  const label = tag.slice(SECTION_TAG_PREFIX.length);
  const slash = label.indexOf("/");
  const key = (slash === -1 ? label : label.slice(0, slash)).trim();
  const name = slash === -1 ? undefined : label.slice(slash + 1).trim();
  if (key === "" || name === "") return null;
  return name === undefined ? { key } : { key, name };
}

const LONG_WAIT_TAG_PREFIX = "long-wait:";

/** Minutes this session may wait for the user before it turns red, or "never". */
export type ThreadLongWait = number | "never";

/** The thread's own limit. Null follows the setting. */
export function threadLongWaitOf(tags: ReadonlyArray<string> | undefined): ThreadLongWait | null {
  const value = tags
    ?.findLast((tag) => tag.startsWith(LONG_WAIT_TAG_PREFIX))
    ?.slice(LONG_WAIT_TAG_PREFIX.length);
  if (value === undefined) return null;
  if (value === "never") return value;
  const minutes = Number(value);
  return Number.isSafeInteger(minutes) && minutes > 0 ? minutes : null;
}

/** The tag changes, in order, that give a thread this limit alone. */
export function longWaitTagChanges(
  tags: ReadonlyArray<string> | undefined,
  limit: ThreadLongWait | null,
): ReadonlyArray<{ readonly tag: ThreadTag; readonly tagged: boolean }> {
  const next = limit === null ? null : (`${LONG_WAIT_TAG_PREFIX}${limit}` as ThreadTag);
  const old = (tags ?? []).filter(
    (tag) => tag.startsWith(LONG_WAIT_TAG_PREFIX) && tag !== next,
  ) as ThreadTag[];
  return [
    ...(next === null ? [] : [{ tag: next, tagged: true }]),
    ...old.map((tag) => ({ tag, tagged: false })),
  ];
}

/** Tags without section labels: what a fork keeps, and what a list of tags may show. */
export const withoutSectionTags = (tags: ReadonlyArray<string>): ReadonlyArray<string> =>
  tags.filter((tag) => !isSectionTag(tag));

/** The tag changes, in order, that leave a thread with `section` as its only section label. */
export function sectionTagChanges(
  tags: ReadonlyArray<string> | undefined,
  section: ThreadSection | null,
): ReadonlyArray<{ readonly tag: ThreadTag; readonly tagged: boolean }> {
  const next = section === null ? null : sectionTag(section);
  const old = (tags ?? []).filter((tag) => isSectionTag(tag) && tag !== next) as ThreadTag[];
  return [
    ...(next === null ? [] : [{ tag: next, tagged: true }]),
    ...old.map((tag) => ({ tag, tagged: false })),
  ];
}
