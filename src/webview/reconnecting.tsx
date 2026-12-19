import { createContext, useContext } from "react";

/** True while the host recovers a dropped connection and shows the last state it had. */
export const Reconnecting = createContext(false);
export const useReconnecting = () => useContext(Reconnecting);

/** While the connection recovers, answers wait like a draft: fields stay editable, the actions come back once it reconnects. */
export function HeldNote({ held }: { held: boolean }) {
  return held ? <p className="subtle" role="status">Answer when it reconnects</p> : null;
}
