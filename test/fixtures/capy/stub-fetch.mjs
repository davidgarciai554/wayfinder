// Preloaded with --import in the CLI tests: replaces fetch so no test ever reaches the real API.
const mode = process.env.CAPY_STUB;
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, init) => {
  const authorization = String(init?.headers?.authorization ?? '');
  if (mode === 'throw') throw Object.assign(new Error(`request failed: ${authorization}`), { cause: new Error(authorization) });
  const u = new URL(String(url));
  if (u.origin !== 'https://api.capy.ai') return json(500, {});
  if (u.pathname === '/api/v1/projects') return json(200, { items: [{ id: 'prj_1', code: 'WAYF', name: 'Wayfinder', repos: [] }] });
  if (u.pathname === '/api/v1/threads') return json(200, { items: [{ id: 'thr_1', title: 'Crew de CO-1' }], cursor: null });
  if (u.pathname === '/api/v1/usage/series') {
    const start = new Date(Math.floor((Date.now() - 24 * 3600 * 1000) / 3600000) * 3600000).toISOString();
    const row = { start, end: start, dimensions: { threadId: 'thr_1', itemType: 'llm', itemId: 'anthropic/claude-opus-5-5', model: 'anthropic/claude-opus-5-5', label: 'Opus' }, tokens: { inputTokens: 80, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 40 } };
    return json(200, { currency: 'USD', from: '', to: '', granularity: 'hour', groupBy: ['thread', 'item'], items: [row], cursor: null });
  }
  return json(404, {});
};
