/** Stands in for the extension, the owner of half-finished answers, for pages driven without a host. */
export function answerStore() {
  const held = window.__held = {}, push = () => setTimeout(() => window.__replace({ answering: { ...window.__state.answering, held: Object.fromEntries(Object.entries(held).map(([id, { base64: _, ...answer }]) => [id, answer])) } }), 30);
  let revision = 0; const windows = window.__questionWindows = new Set(); window.__raise = answer => { answer.revision = ++revision; };
  return ({ method, params }) => {
    const id = params?.requestId?.split(':reopened:')[0], answer = held[id], change = patch => { held[id] = { index: 0, answers: {}, files: [], base64: {}, ...held[id], ...patch }; push(); };
    if (method === 'editAnswer') {
      const { edit } = params;
      if (params.machine !== window.__state.answering.machine) return { error: 'This chat is not open here on that machine any more. Nothing was sent or changed.' };
      if (edit.type === 'show') { change({ index: edit.index, revision: answer?.revision ?? 0 }); return { result: answer?.revision ?? 0 }; }
      if (params.revision !== (answer?.revision ?? 0)) return { error: 'This answer was changed in another place. Look at it again.' };
      revision++;
      if (edit.type === 'answer') change({ revision, answers: { ...answer?.answers, [edit.question]: edit.answer } });
      if (edit.type === 'add') { const files = [...answer?.files ?? []], at = files.findIndex(({ key }) => edit.before?.includes(key)); files.splice(at < 0 ? files.length : at, 0, edit.file); change({ revision, files, base64: { ...answer?.base64, [edit.file.key]: edit.base64 } }); }
      if (edit.type === 'remove') change({ revision, files: answer.files.filter(file => file.key !== edit.key) });
      return { result: revision };
    }
    if (method === 'firstQuestionWindow') { const first = !windows.has(id); windows.add(id); return { result: first }; }
    if (method === 'answerFile') return { result: answer.base64[params.key] };
    if (method === 'deleteAnswer') { delete held[id]; push(); return { result: true }; }
    if (method === 'submitAnswer' && params.side === undefined) { delete held[id]; push(); }
    return null;
  };
}
