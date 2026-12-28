import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { SessionUnsent } from "@t3tools/contracts/sessionDrafts";
import { nextUnsentStep, unsentWriter, type SyncedUnsent } from "../shared/unsentText.js";
import { createUnsentSync, MAX_RETRIES, RETRY_AFTER_MS } from "./unsentSync.js";

const SINCE = "2026-01-01T00:00:00.000Z";
/** A session's server with one message box of this computer, which does what the page does with an offer. */
function session(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const state = { unsent: null as SessionUnsent | null, text: "", refuses: false, saves: 0, losesAnswer: false, beforeAnswer: () => {} };
  const boxes = new Set<ReturnType<typeof makeBox>>();
  const write = (text: string, writer = "another computer") => {
    state.text = text; state.unsent = { revision: (state.unsent?.revision ?? 0) + 1, writer, isEmpty: text === "", updatedAt: SINCE };
    for (const box of boxes) box.hear(); return state.unsent;
  };
  function makeBox(id: string, kept?: { text: string; synced: SyncedUnsent | undefined }) {
    const writer = unsentWriter("here", id), record = kept ?? { text: "", synced: undefined as SyncedUnsent | undefined }, flags = { unfinished: false, sending: false };
    const answer = async () => { const { beforeAnswer } = state; state.beforeAnswer = () => {}; await Promise.resolve(); beforeAnswer(); };
    const make = () => createUnsentSync({ writer, content: () => record.text, synced: () => record.synced, note: (synced) => { record.synced = synced; }, isUnfinished: () => flags.unfinished, isBeingSent: () => flags.sending }, {
      save: async (revision) => {
        state.saves += 1; const { text } = record; await answer(); if (state.refuses) return "failed";
        if (revision !== (state.unsent?.revision ?? 0)) return "changed";
        const saved = write(text, writer); if (state.losesAnswer) throw new Error("Connection lost."); return { saved, files: undefined };
      },
      open: async () => { const { unsent, text } = state; await answer(); if (state.losesAnswer) throw new Error("Connection lost."); return { revision: unsent!.revision, same: text === record.text, content: { text, files: [] } }; },
    }, () => { if (page) act(); });
    let sync = make(), page = true;
    const act = () => { const offer = sync.offer(); if (offer?.step !== "take" && offer?.step !== "empty") return; record.text = offer.step === "take" ? state.text : ""; record.synced = { revision: state.unsent!.revision, content: record.text }; sync.changed(); };
    const box = { record, flags, get text() { return record.text; }, get sync() { return sync; }, hear: () => { if (sync.isShown) sync.show(state.unsent); },
      type: (text: string) => { record.text = text; sync.changed(); }, flag: (change: Partial<typeof flags>) => { Object.assign(flags, change); sync.changed(); },
      show: () => { boxes.add(box); sync.show(state.unsent); }, close: async () => { await sync.hide(); boxes.delete(box); },
      /** VS Code starts anew. The record is all that is left. */
      reload: () => { page = false; boxes.delete(box); return makeBox(id, JSON.parse(JSON.stringify(record))); } };
    return box;
  }
  const later = async (ms = 1_500) => { t.mock.timers.tick(ms); for (let turn = 0; turn < 30; turn += 1) await Promise.resolve(); };
  return { state, write, box: (id = "a") => { const box = makeBox(id); box.show(); return box; }, later };
}

test("A pause in typing is saved, and another computer is followed", async (t) => {
  const { state, write, box, later } = session(t), a = box();
  a.type("Half a sentence"); assert.equal(state.saves, 0); await later(); assert.equal(state.text, "Half a sentence");
  write("A whole sentence."); await later(); assert.equal(a.text, "A whole sentence."); assert.equal(state.saves, 1, "What came from there does not go back");
  write(""); await later(); assert.equal(a.text, "");
});

test("Text of its own is never replaced: the person picks", async (t) => {
  const { state, write, box, later } = session(t), a = box();
  a.type("Mine"); write("From elsewhere"); await later(); assert.equal(a.text, "Mine"); assert.equal(state.text, "From elsewhere");
  assert.deepEqual(a.sync.offer(), { step: "offer", revision: 1, since: SINCE, readable: true }); assert.deepEqual(a.sync.other(), { text: "From elsewhere", files: [] });
  // Keep mine.
  a.sync.keepMine(a.sync.offer()!.revision); await later(); assert.equal(state.text, "Mine"); assert.equal(a.sync.offer(), null);
  // Use it: the box's own text goes to the drafts, which empties the box.
  a.type("Mine again"); write("Another one"); await later(); assert.equal(a.sync.offer()?.step, "offer"); a.type(""); await later(); assert.equal(a.text, "Another one"); assert.equal(state.text, "Another one");
});

test("Both texts together go to all computers, and one that could not be fetched is offered unread", async (t) => {
  const { state, write, box, later } = session(t), a = box();
  a.type("Mine"); const theirs = write("Theirs"); await later(); a.record.synced = { revision: theirs!.revision, content: "" }; a.type("Mine\n\nTheirs"); assert.equal(a.sync.offer(), null); await later(); assert.equal(state.text, "Mine\n\nTheirs"); assert.equal(a.sync.offer(), null);
  state.losesAnswer = true; a.type("Mine again"); write("Another one"); await later(); assert.deepEqual([a.sync.offer()?.step, a.sync.offer()?.readable, a.sync.other()], ["offer", undefined, null]);
  // Nobody has read it, so nothing replaces it. It is fetched again, and then it can.
  assert.equal(a.sync.keepMine(a.sync.offer()!.revision), false); a.type("Mine again!"); await later(); assert.equal(state.text, "Another one"); state.losesAnswer = false; await later(RETRY_AFTER_MS); assert.equal(a.sync.offer()?.readable, true); assert.equal(a.sync.keepMine(a.sync.offer()!.revision), true); await later(); assert.equal(state.text, "Mine again!");
});

test("The same words on both sides are nothing to ask about", async (t) => {
  const { state, write, box, later } = session(t); write("The same"); const a = box("a"); await later(); assert.equal(a.text, "The same");
  a.record.synced = undefined; await a.close(); a.show(); await later(); assert.equal(a.sync.offer(), null); assert.equal(a.record.synced!.revision, 1); assert.equal(state.saves, 0);
});

test("A sent text does not come back: sent during its save, without the server, and before a reload", async (t) => {
  const { state, box, later } = session(t), a = box();
  a.type("A message"); state.beforeAnswer = () => { a.type(""); void a.close(); }; await later(); await later(0);
  assert.deepEqual([state.unsent!.revision, state.unsent!.isEmpty], [2, true], "At once, not after another wait"); assert.equal(a.text, "");
  a.show(); a.type("Another"); await later(); state.refuses = true; a.type(""); await later(); await a.close(); assert.equal(state.text, "Another");
  state.refuses = false; const back = a.reload(); assert.equal(back.record.synced!.content, "Another", "The record still says what the server has"); back.show(); await later(); assert.equal(back.text, ""); assert.equal(state.text, "");
});

test("An answer that got lost is made up for", async (t) => {
  const { state, box, later } = session(t), a = box();
  state.losesAnswer = true; a.type("A message"); await later(); state.losesAnswer = false; assert.equal(state.text, "A message"); assert.equal(a.record.synced!.sending, true);
  const back = a.reload(); back.record.text = ""; back.show(); await later(); assert.equal(state.text, ""); assert.equal(back.text, ""); assert.equal(back.record.synced!.sending, undefined);
});

test("A message that is being sent is not saved, and one that could not be sent stays", async (t) => {
  const { state, box, later } = session(t), a = box();
  a.type("A message"); await later(); a.flag({ sending: true }); a.type("A message!"); await later(); assert.equal(state.text, "A message");
  a.record.text = "A message"; a.flag({ sending: false }); await later(); assert.equal(state.saves, 1); assert.equal(a.text, "A message");
});

test("Two tabs of a session have boxes of their own", async (t) => {
  const { state, write, box, later } = session(t), a = box("a"), b = box("b");
  a.type("In the first tab"); await later(); assert.equal(b.text, "", "It is not filled from the other tab");
  b.type("In the second"); await later(); assert.equal(state.text, "In the first tab", "nor writes over its text"); assert.equal(b.sync.offer(), null); assert.equal(a.text, "In the first tab");
  // The first one's is sent: then the other's goes.
  a.type(""); await later(); await later(); assert.equal(state.text, "In the second"); assert.equal(a.text, ""); assert.equal(b.text, "In the second");
  // A text of another computer that is in both and sent from one is gone from both.
  b.type(""); await later(); write("From elsewhere"); await later(); assert.deepEqual([a.text, b.text], ["From elsewhere", "From elsewhere"]);
  a.type(""); await later(); assert.deepEqual([a.text, b.text, state.text], ["", "", ""]);
});

test("A key or a file that is not ready keeps the text here, and is not written over", async (t) => {
  const { state, write, box, later } = session(t), a = box();
  a.flag({ unfinished: true }); a.type("With a key"); await later(); assert.equal(state.saves, 0);
  a.type(""); write("From elsewhere"); await later(); assert.equal(a.text, ""); assert.equal(a.sync.offer()?.step, "offer");
  a.flag({ unfinished: false }); await later(); assert.equal(a.text, "From elsewhere");
});

test("A refused save is tried a few times, and again after a change", async (t) => {
  const { state, box, later } = session(t), a = box(); state.refuses = true; a.type("Refused"); await later();
  for (let time = 0; time < 20; time += 1) await later(RETRY_AFTER_MS); assert.equal(state.saves, MAX_RETRIES + 1);
  a.type("Refused again"); await later(); assert.equal(state.saves, MAX_RETRIES + 2);
});

test("A server that lost its records starts over", async (t) => {
  const { state, box, later } = session(t), a = box(); a.type("Kept"); await later(); a.type("Kept on"); await later(); assert.equal(state.unsent!.revision, 2);
  state.unsent = null; a.hear(); a.type("Kept here"); await later(); await later(RETRY_AFTER_MS); await later(); assert.equal(state.text, "Kept here"); assert.equal(state.unsent!.revision, 1);
});

test("An empty box that knows nothing takes the text, and one whose text was emptied elsewhere keeps what was typed since", () => {
  const remote = (revision: number, isEmpty: boolean, writer = "other") => ({ revision, isEmpty, writer, updatedAt: SINCE }) as SessionUnsent, step = (synced: SyncedUnsent, box: string, unsent: SessionUnsent | null) => nextUnsentStep({ synced, box, remote: unsent, writer: "here.a" });
  assert.equal(step({ revision: 0, content: "" }, "", remote(3, false)), "take"); assert.equal(step({ revision: 2, content: "x" }, "x", remote(3, true)), "empty"); assert.equal(step({ revision: 2, content: "x" }, "x and y", remote(3, true)), "adopt");
  assert.equal(step({ revision: 2, content: "x" }, "", remote(2, false)), "save"); assert.equal(step({ revision: 2, content: "x" }, "", remote(3, false)), "take"); assert.equal(step({ revision: 0, content: "" }, "", remote(3, false, "here.b")), "none");
});
