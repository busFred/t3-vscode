import { memo, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { ComposerLink } from "@t3tools/client-runtime/composer-editor/links";
import type { MessageParts } from "../../shared/messageDocument";
import { keepField, keptField } from "./fieldInPage";
import { MessageField, type MessageChip, type MessageHandlers } from "./MessageField";

/** Draws the message box's text. What stands in it is the field's; the draft only says what it should be. */
export function MessageEditor({ draftKey, field, value, parts, handlers, disabled, readOnly, attributes, chip, link }: {
  /** Whose text it is. It stays the same while this box is there. */
  readonly draftKey: string; readonly field: RefObject<MessageField | null>; readonly value: string; readonly parts: MessageParts; readonly handlers: MessageHandlers;
  readonly disabled: boolean; readonly readOnly: boolean; readonly attributes: Readonly<Record<string, string | undefined>>; readonly chip: (chip: MessageChip) => ReactNode;
  readonly link: (link: ComposerLink, edit: () => void) => ReactNode;
}) {
  const place = useRef<HTMLDivElement>(null), latest = useRef(handlers); latest.current = handlers;
  const [own, setOwn] = useState<MessageField | null>(null);
  useLayoutEffect(() => {
    const made = keptField(draftKey) ?? new MessageField(); made.show(latest, place.current!); field.current = made; setOwn(made);
    return () => { field.current = null; made.hide(); if (made.hasSteps) keepField(draftKey, made); else made.destroy(); };
  }, [field, draftKey]);
  // Before the text, which is read with them, and all before the browser draws.
  useLayoutEffect(() => { own?.setParts(parts); }, [own, parts]);
  useLayoutEffect(() => { if (!own) return; if (own.value !== value) own.load(value); else own.settle(); }, [own, value]);
  useLayoutEffect(() => { if (!own) return; own.disabled = disabled; own.readOnly = readOnly; }, [own, disabled, readOnly]);
  const shown = JSON.stringify(attributes);
  useLayoutEffect(() => { own?.editor.view.setProps({ attributes: Object.fromEntries(Object.entries(JSON.parse(shown) as Record<string, string>)) }); }, [own, shown]);
  return <div className="message-editor" ref={place} data-empty={value === "" || undefined} data-placeholder={attributes["aria-placeholder"]}>{own ? <><Chips field={own} draw={chip} /><Links field={own} draw={link} /></> : null}</div>;
}
const Chips = memo(function Chips({ field, draw }: { readonly field: MessageField; readonly draw: (chip: MessageChip) => ReactNode }) {
  const chips = useSyncExternalStore(field.subscribe, field.chipsShown), keys = useMemo(() => new WeakMap<HTMLElement, string>(), []), count = useRef(0);
  return chips.map((chip) => { let key = keys.get(chip.dom); if (!key) keys.set(chip.dom, key = String(count.current++)); return createPortal(draw(chip), chip.dom, key); });
});
const Links = memo(function Links({ field, draw }: { readonly field: MessageField; readonly draw: (link: ComposerLink, edit: () => void) => ReactNode }) {
  const links = useSyncExternalStore(field.links.subscribe, field.links.read);
  return Array.from(links, ([element, link]) => createPortal(draw(link, () => field.editLink(element)), element, link.id));
});
