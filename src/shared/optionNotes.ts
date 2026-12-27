/** What the user wrote beside single options of a question. The agent reads it as text of the answer, so every server takes it. */
interface NotedOption { readonly label: string; readonly value?: string | undefined }
/** By the option's value. */
export type OptionNotes = Readonly<Record<string, string>>;
/** An option can be called `constructor`, which every object has. */
export const own = <Value>(record: Readonly<Record<string, Value>> | undefined, key: string): Value | undefined => record && Object.hasOwn(record, key) ? record[key] : undefined;
/** The user's words with the notes before them, one line each, as T3 Code writes and reads them. Further lines are indented, so they never look like the words or another note. */
export function wordsWithOptionNotes(options: ReadonlyArray<NotedOption>, notes: OptionNotes, files: Readonly<Record<string, ReadonlyArray<string>>>, chosen: (value: string) => boolean, words: string): string {
  const lines = options.flatMap((option, at) => {
    const value = option.value ?? option.label, note = own(notes, value)?.trim() ?? "", names = own(files, value) ?? [];
    if (!note && !names.length) return [];
    const text = [note, names.length ? `(attached: ${names.join(", ")})` : ""].filter(Boolean).join(note.includes("\n") ? "\n" : " ");
    const about = [...(options.filter(({ label }) => label === option.label).length > 1 ? [`option ${at + 1}`] : []), ...(chosen(value) ? [] : ["not chosen"])];
    return [`Note on ${JSON.stringify(option.label)}${about.length ? ` (${about.join(", ")})` : ""}: ${text.replace(/\r?\n/g, "\n  ")}`];
  });
  return [lines.join("\n"), words].filter(Boolean).join("\n\n");
}
