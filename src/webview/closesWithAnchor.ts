import { useLayoutEffect } from "react";
import { isAway } from "./borrowedFocus";

/**
 * A menu is drawn above the page, so it does not go by itself when the box with its button is put away, as for a question: it would keep the
 * keyboard, and the next key would choose in it. The look comes with every draw, as the box is put away by one.
 */
export function useClosesWithAnchor(anchor: () => Element | null | undefined, onClose: () => void): void {
  useLayoutEffect(() => { const button = anchor(); if (button && isAway(button)) onClose(); });
}
