/** The extension's store of unsent answers, for pages driven without a host. It outlives a reload of the page. */
export function answerStore() {
  const all = JSON.parse(sessionStorage.getItem('answers') ?? '{}'), keep = () => sessionStorage.setItem('answers', JSON.stringify(all));
  const empty = () => ({ index: 0, answers: {}, questions: {}, files: [] });
  window.__answers = all;
  const forget = id => { delete all[id]; const drafts = window.__state.answerDrafts; if (drafts) window.__replace({ answerDrafts: { ...drafts, left: drafts.left.filter(entry => entry !== id) } }); };
  return ({ method, params }) => {
    const id = params?.requestId?.split(':reopened:')[0];
    if (method === 'loadAnswer' || method === 'claimAnswer') return { result: all[id] ?? null };
    if (method === 'saveAnswer') all[id] = { ...empty(), ...all[id], ...params.answer };
    else if (method === 'keepAnswerFile') { const { key, question, name, type, base64 } = params; all[id] = { ...empty(), ...all[id], files: [...all[id]?.files ?? [], { key, question, name, type, base64 }] }; }
    else if (method === 'dropAnswerFile') { if (all[id]) all[id] = { ...all[id], files: all[id].files.filter(file => file.key !== params.key) }; }
    else if (method === 'settleAnswer') { if (params.taken) forget(id); }
    else if (method === 'respondToRequest' && params.answers) { delete all[id]; keep(); return null; }
    else return null;
    keep(); return { result: true };
  };
}
