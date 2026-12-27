import type { MessageField } from "./MessageField";

/** The message box's field, for code that has no part in drawing it, and for the checks. */
export const messageField = (page: ParentNode = document): MessageField | undefined => page.querySelector<HTMLElement>('.composer-field [aria-label="Message"]')?.messageField;
declare global { interface HTMLElement { messageField?: MessageField } }
