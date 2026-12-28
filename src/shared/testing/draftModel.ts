/**
 * What a draft with pictures has to do, written from the rules and not from the code: text the user typed or marked never changes and never
 * goes; a label is a label only while it is exactly what a picture of the draft is called.
 */
export interface ModelPicture { readonly id: string; readonly name: string; readonly number: number; /** Description to whether the user wrote it. */ readonly called: Map<string, boolean>; away?: boolean }
export interface ModelDraft { text: string; pictures: ModelPicture[]; next: number }
export interface ModelRange { readonly from: number; readonly to: number }
interface Label extends ModelRange { readonly picture: ModelPicture; readonly words: string }
export interface Incoming { readonly id: string; readonly name: string; readonly picture: boolean }

const show = (number: number, words: string) => words === "" ? `[Image ${number}]` : `[Image ${number}: ${words}]`;
const blank = (text: string) => /^\s*$/.test(text);
/** One line of at most 4,000 characters, words one plain space apart, no brackets and no backslash. */
const canDescribe = (text: string) => text !== "" && text.length <= 4_000 && text.split(" ").every((word) => word !== "" && !/[\s[\]\\]/.test(word));
const calledByFile = (name: string) => name === "image.png" ? "" : name;

export function labelsOf(draft: ModelDraft): Label[] {
  const found: Label[] = [];
  for (const picture of draft.pictures) for (const words of picture.called.keys()) {
    const label = show(picture.number, words);
    for (let at = draft.text.indexOf(label); at >= 0; at = draft.text.indexOf(label, at + 1)) found.push({ from: at, to: at + label.length, picture, words });
  }
  return found.sort((a, b) => a.from - b.from);
}
/** The link of an attached file is one piece too: nothing goes into it. */
const links = (text: string) => [...text.matchAll(/\[([^[\]\n]{0,512})\]\(t3-context:\/\/v1\/file\/([A-Za-z0-9_-]{1,128})\)/g)].map((match) => ({ from: match.index, to: match.index + match[0].length }));
export const shownPictures = (draft: ModelDraft) => draft.pictures.filter((picture) => !picture.away || labelsOf(draft).some((label) => label.picture === picture));
const put = (draft: ModelDraft, { from, to }: ModelRange, text: string) => { draft.text = draft.text.slice(0, from) + text + draft.text.slice(to); };
export const type = (draft: ModelDraft, marked: ModelRange, text: string) => put(draft, marked, text);

/** Behind what is marked, and behind a label the end is in, with a space where the text would touch. */
function behind(draft: ModelDraft, marked: ModelRange): { at: number; space: string } {
  const inside = [...links(draft.text), ...labelsOf(draft)].find(({ from, to }) => from < marked.to && marked.to < to), at = inside ? inside.to : marked.to;
  return { at, space: marked.to > marked.from && !blank(draft.text[at - 1] ?? " ") ? " " : "" };
}
/** Files from outside T3: a paste, a drop or the paperclip. The first picture takes a marked label's place, or marked words as its description. */
export function addFiles(draft: ModelDraft, marked: ModelRange, files: ReadonlyArray<Incoming>): void {
  const part = draft.text.slice(marked.from, marked.to), inner = part.trim(), from = marked.from + part.indexOf(inner), to = from + inner.length, labels = labelsOf(draft), after = behind(draft, marked);
  let range: ModelRange | undefined, words: string | undefined;
  if (inner !== "" && files.some(({ picture }) => picture)) {
    const label = labels.find((entry) => entry.from === from && entry.to === to);
    if (label) { range = label; label.picture.away = true; if (label.words !== "" && label.picture.called.get(label.words)) words = label.words; }
    else if (canDescribe(inner) && ![...labels, ...links(draft.text)].some((entry) => entry.from <= to && from <= entry.to)) { range = { from, to }; words = inner; }
  }
  const written = files.map((file) => {
    if (!file.picture) return `[${file.name}](t3-context://v1/file/${file.id})`;
    const own = words ?? calledByFile(file.name), number = draft.next++; draft.pictures.push({ id: file.id, name: file.name, number, called: new Map([[own, words !== undefined]]) }); words = undefined; return show(number, own);
  }).join(" ");
  put(draft, range ?? { from: after.at, to: after.at }, (range ? "" : after.space) + written);
}
export function describe(draft: ModelDraft, label: Label, words: string): void { label.picture.called.set(words, words !== "" || label.picture.called.get(words) === true); put(draft, label, show(label.picture.number, words)); }
/** The user's words stay; what we called it after its file goes with it. */
export function remove(draft: ModelDraft, picture: ModelPicture): void {
  for (const label of labelsOf(draft).filter((entry) => entry.picture === picture).reverse()) put(draft, label, picture.called.get(label.words) ? label.words : "");
  draft.pictures = draft.pictures.filter((entry) => entry !== picture);
}
/** Pictures are numbered as the text names them. */
export function sent(draft: ModelDraft): string {
  const order: ModelPicture[] = [], labels = labelsOf(draft); let text = "", at = 0;
  for (const { from, to, picture, words } of labels) { if (!order.includes(picture)) order.push(picture); text += `${draft.text.slice(at, from)}![${words || "Picture"}](picture ${order.indexOf(picture) + 1})`; at = to; }
  return text + draft.text.slice(at);
}
