/** Stands in for the extension, the owner of half-finished answers, for pages driven without a host. */
export function answerStore() {
  const held = window.__held = {}, push = () => setTimeout(() => window.__replace({ answers: Object.fromEntries(Object.entries(held).map(([id, { base64: _, ...answer }]) => [id, answer])) }), 30);
  let revision = 0;
  return ({ method, params }) => {
    const id = params?.requestId?.split(':reopened:')[0], answer = held[id], change = patch => { held[id] = { index: 0, answers: {}, files: [], base64: {}, ...held[id], ...patch }; push(); };
    if (method === 'editAnswer') {
      const { edit } = params;
      if (edit.type === 'show') { if (answer) change({ index: edit.index }); return { result: revision }; }
      revision++;
      if (edit.type === 'answer') change({ revision, answers: { ...answer?.answers, [edit.question]: edit.answer } });
      if (edit.type === 'add') change({ revision, files: [...answer?.files ?? [], edit.file], base64: { ...answer?.base64, [edit.file.key]: edit.base64 } });
      if (edit.type === 'remove') change({ revision, files: answer.files.filter(file => file.key !== edit.key) });
      return { result: revision };
    }
    if (method === 'answerFile') return { result: answer.base64[params.key] };
    if (method === 'answerForMessage') return { result: { revision: answer.revision, text: `> What should it show?\n\n${answer.answers.three?.customAnswer ?? ''}`, files: answer.files.map(file => ({ ...file, base64: answer.base64[file.key] })) } };
    if (method === 'deleteAnswer') { delete held[id]; push(); return { result: true }; }
    if (method === 'respondToRequest' && params.held !== undefined) { delete held[id]; push(); }
    return null;
  };
}
