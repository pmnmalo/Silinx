// The MCP server's tools called by the tests as an assistant calls them (#10944), one copy for all: a file that calls
// tools takes `call` and `ok` from here (test/helper-copies.test.js refuses a new copy). It imports no module of the
// server: the test gives it `handle` (server/mcp.js), imported once its scratch folders are set (server-helpers.js scratchEnv).
import assert from 'node:assert/strict';

/** { call, ok } over the server's `handle`. call(name, args): a tool's answer, { text, data, isError }; ok: the same, the test
 *  failed with the tool's text when it is an error. `data`: what is made of its structured content (mcp-label.js unlabelled). */
export function mcpTools(handle, { data = d => d } = {}) {
  let id = 0;
  const call = async (name, args = {}) => {
    const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
    return { text: r.content[0].text, data: data(r.structuredContent), isError: r.isError };
  };
  const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
  return { call, ok };
}
