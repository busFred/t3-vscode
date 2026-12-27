/** What the box takes while a question waits: its answer, or a message. */
export function AnswerTabs({ open, onOpen }: { readonly open: "answer" | "message"; readonly onOpen: () => void }) {
  return <div className="answer-tabs" role="tablist" aria-label="What you write">{(["answer", "message"] as const).map((tab) =>
    <button key={tab} type="button" role="tab" aria-selected={open === tab} /* A second click leaves the focus in the box that the first one opened. */ onMouseDown={open === tab ? (event) => event.preventDefault() : undefined} onClick={open === tab ? undefined : onOpen}>{tab === "answer" ? "Answer" : "My message"}</button>)}</div>;
}
