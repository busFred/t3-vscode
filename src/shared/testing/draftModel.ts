/**
 * What a draft with pictures has to do, written from the rules and not from the code: text the user typed or marked never changes and never
 * goes; a label is a label only while it is exactly what a picture of the draft is called.
 */
export interface ModelPicture { readonly id: string; readonly name: string; readonly number: number; /** Description to whether the user wrote it. */ readonly called: Map<string, boolean>; away?: boolean }
export interface ModelDraft { text: string; pictures: ModelPicture[]; next: number; readonly files: Set<string> }
export interface ModelRange { readonly from: number; readonly to: number }
interface Label extends ModelRange { readonly picture: ModelPicture; readonly words: string }
export interface ModelClip { readonly text: string; readonly labels: ReadonlyArray<{ readonly from: number; readonly to: number; readonly id: string; readonly name: string; readonly words: string }> }
export interface Incoming { readonly id: string; readonly name: string; readonly picture: boolean }

const show = (number: number, words: string) => words === "" ? `[Image ${number}]` : `[Image ${number}: ${words}]`;
const blank = (text: string) => /^\s*$/.test(text);
/** One line of at most 200 characters, words one plain space apart, no brackets and no backslash. */
const canDescribe = (text: string) => text !== "" && text.length <= 200 && text.split(" ").every((word) => word !== "" && !/[\s[\]\\]/.test(word));
const calledByFile = (name: string) => name === "image.png" ? "" : name;

export function labelsOf(draft: ModelDraft): Label[] {
  const found: Label[] = [];
  for (const picture of draft.pictures) for (const words of picture.called.keys()) {
    const label = show(picture.number, words);
    for (let at = draft.text.indexOf(label); at >= 0; at = draft.text.indexOf(label, at + 1)) found.push({ from: at, to: at + label.length, picture, words });
  }
  return found.sort((a, b) => a.from - b.from);
}
/** The link of an attached file is one piece too: nothing goes into it, and a part of it stands for all of it. */
const links = (text: string) => [...text.matchAll(/\[([^[\]\n]{0,512})\]\(t3-context:\/\/v1\/file\/([A-Za-z0-9_-]{1,128})\)/g)].map((match) => ({ from: match.index, to: match.index + match[0].length, name: match[1]!, id: match[2]! }));
export const shownPictures = (draft: ModelDraft) => draft.pictures.filter((picture) => !picture.away || labelsOf(draft).some((label) => label.picture === picture));
const put = (draft: ModelDraft, { from, to }: ModelRange, text: string) => { draft.text = draft.text.slice(0, from) + text + draft.text.slice(to); };
export const type = (draft: ModelDraft, marked: ModelRange, text: string) => put(draft, marked, text);

/** Behind what is marked, and behind a label the end is in, with a space where the text would touch. */
function behind(draft: ModelDraft, marked: ModelRange): { at: number; space: string } {
  const inside = [...labelsOf(draft), ...links(draft.text)].find(({ from, to }) => from < marked.to && marked.to < to), at = inside ? inside.to : marked.to;
  return { at, space: marked.to > marked.from && !blank(draft.text[at - 1] ?? " ") ? " " : "" };
}
interface Placed { readonly picture?: ModelPicture; readonly words: string; readonly byUser: boolean; readonly link?: string }
/** `spaces` stand before, between and after what is placed. */
function placePictures(draft: ModelDraft, marked: ModelRange, placed: Placed[], spaces: ReadonlyArray<string>): void {
  const first = placed.findIndex(({ picture }) => picture), part = draft.text.slice(marked.from, marked.to), inner = part.trim(), from = marked.from + part.indexOf(inner), to = from + inner.length;
  let range: ModelRange | undefined;
  if (first >= 0 && inner !== "") {
    const labels = labelsOf(draft), label = labels.find((entry) => entry.from === from && entry.to === to);
    if (label) {
      range = label; if (label.words !== "" && label.picture.called.get(label.words)) placed[first] = { ...placed[first]!, words: label.words, byUser: true };
      if (!placed.some(({ picture }) => picture === label.picture)) label.picture.away = true;
    } else if (canDescribe(inner) && !placed[first]!.byUser && ![...labels, ...links(draft.text)].some((entry) => entry.from < to && from < entry.to)) { range = { from, to }; placed[first] = { ...placed[first]!, words: inner, byUser: true }; }
  }
  const after = behind(draft, marked), written = placed.map(({ picture, words, link }) => picture ? show(picture.number, words) : link!);
  put(draft, range ?? { from: after.at, to: after.at }, (range ? "" : after.space) + spaces[0] + written.map((text, index) => text + spaces[index + 1]!).join(""));
  for (const { picture, words, byUser } of placed) if (picture) picture.called.set(words, byUser || picture.called.get(words) === true);
}
const newPicture = (draft: ModelDraft, id: string, name: string): ModelPicture => { const picture = { id, name, number: draft.next++, called: new Map<string, boolean>() }; draft.pictures.push(picture); return picture; };
/** Files from outside T3: a paste, a drop or the paperclip. */
export function addFiles(draft: ModelDraft, marked: ModelRange, files: ReadonlyArray<Incoming>): void {
  for (const file of files) if (!file.picture) draft.files.add(file.id);
  placePictures(draft, marked, files.map((file) => file.picture ? { picture: newPicture(draft, file.id, file.name), words: calledByFile(file.name), byUser: false } : { words: "", byUser: false, link: `[${file.name}](t3-context://v1/file/${file.id})` }), ["", ...files.map((_, index) => index === files.length - 1 ? "" : " ")]);
}
/** Labels are copied whole. Nothing but what can be seen goes along. */
export function copy(draft: ModelDraft, marked: ModelRange): { clip: ModelClip; range: ModelRange } {
  let { from, to } = marked; for (const label of [...labelsOf(draft), ...links(draft.text)]) { if (label.from < marked.from && marked.from < label.to) from = label.from; if (label.from < marked.to && marked.to < label.to) to = label.to; }
  return { range: { from, to }, clip: { text: draft.text.slice(from, to), labels: labelsOf(draft).filter((label) => from <= label.from && label.to <= to).map((label) => ({ from: label.from - from, to: label.to - from, id: label.picture.id, name: label.picture.name, words: label.words })) } };
}
/** `fits`: whether there is room for more pictures. */
export function paste(draft: ModelDraft, marked: ModelRange, clip: ModelClip, fits: boolean, newId: () => string): void {
  const spaces: string[] = []; let at = 0; for (const label of clip.labels) { spaces.push(clip.text.slice(at, label.from)); at = label.to; } spaces.push(clip.text.slice(at));
  const only = clip.labels.length > 0 && spaces.every(blank), part = draft.text.slice(marked.from, marked.to), inner = part.trim(), start = marked.from + part.indexOf(inner);
  const byUser = (label: ModelClip["labels"][number]) => { const own = draft.pictures.find(({ id }) => id === label.id); return own?.called.has(label.words) ? own.called.get(label.words)! : label.words !== ""; };
  // What stays decides whether a picture is still named, and so needs a second copy.
  const over = labelsOf(draft).find((label) => label.from === start && label.to === start + inner.length);
  const gone = !only ? marked : fits && over ? over : { from: marked.to, to: marked.to };
  const named = new Set(labelsOf({ ...draft, text: draft.text.slice(0, gone.from) + draft.text.slice(gone.to) }).map(({ picture }) => picture.id)), taken = new Map<string, ModelPicture | undefined>();
  const pictureFor = (label: ModelClip["labels"][number]) => {
    if (!taken.has(label.id)) { const own = draft.pictures.find(({ id }) => id === label.id); taken.set(label.id, own && !named.has(label.id) ? own : fits ? newPicture(draft, newId(), label.name) : undefined); }
    return taken.get(label.id);
  };
  const origins = clip.labels.map(byUser), pictures = clip.labels.map(pictureFor);
  if (only && pictures.every(Boolean)) { placePictures(draft, marked, clip.labels.map((label, index) => ({ picture: pictures[index]!, words: label.words, byUser: origins[index]! })), spaces); return; }
  // A file's link means nothing in a draft without the file: its name stays.
  spaces.forEach((space, index) => { spaces[index] = space.replace(/\[([^[\]\n]{0,512})\]\(t3-context:\/\/v1\/file\/([A-Za-z0-9_-]{1,128})\)/g, (link, name: string, file: string) => draft.files.has(file) ? link : name); });
  const text = spaces[0] + clip.labels.map((label, index) => (pictures[index] ? show(pictures[index].number, label.words) : label.words || "Picture") + spaces[index + 1]!).join("");
  if (only) { const after = behind(draft, marked); put(draft, { from: after.at, to: after.at }, after.space + text); } else {
    const at = links(draft.text).filter((link) => link.from < marked.to && marked.from < link.to || marked.from === marked.to && link.from < marked.from && marked.from < link.to);
    put(draft, marked.from === marked.to && at[0] ? { from: at[0].to, to: at[0].to } : { from: Math.min(marked.from, ...at.map(({ from }) => from)), to: Math.max(marked.to, ...at.map(({ to }) => to)) }, text);
  }
  clip.labels.forEach((label, index) => { const picture = pictures[index]; if (picture) picture.called.set(label.words, origins[index]! || picture.called.get(label.words) === true); });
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
