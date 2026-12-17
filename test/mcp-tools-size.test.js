// The size of the MCP server's tools/list (#4752): what a client puts in its model's context at every session (it was
// ~147 KB, ~37k tokens). The whole list under a budget, each tool's description and each argument's description short:
// what the tool does and what it needs, not the interface's history (that is the documentation's and the issues').
import { test } from 'node:test';
import assert from 'node:assert/strict';
// The tools come in sets (#5520): the budget is the default list's (the core set's, what every session carries), and each
// set's own, what enabling it adds.
import { TOOLS } from '../server/mcp.js';
import { handle } from '../server/mcp.js';   // (the default list as a session gets it, #5520)
import { SETS, initialSets } from '../server/mcp-sets.js';

/** The budget of tools/list's JSON, in characters, and of one tool's description and one argument's (136 KB since #5449:
 *  the co-design's real boards, serial_terminal, when main was at 128 KB to a few characters; the default list's since
 *  #5520), and of one tool set's; the core set's its own, 28 KB since #7785: Try it (try_it) is one of the three steps
 *  of a design (Try it, Simulate, Implement), in every session as simulate and run_process are (Pedro's, #7809), ~27 KB
 *  with it; 32 KB since #8702 (Pedro's choice, its option 4): the core set at 28,662 characters, 10 under 28 KB, every
 *  core feature paid in poorer descriptions, so the largest tools' prose that repeated their arguments' enums moved into
 *  the arguments' descriptions (26,825), then the budget raised for the headroom left (~5.9k). */
export const LIST_MAX = 136 * 1024, TOOL_MAX = 700, ARG_MAX = 250, SET_MAX = 24 * 1024, CORE_MAX = 32 * 1024;
const list = TOOLS.map(({ run, ...t }) => t);

test('#4752 tools/list under its budget: a session\'s default list (#5520: the core set)', async () => {
  const sets = initialSets({}, () => assert.fail('no warning'));
  const r = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { initialized: true, sets });
  const size = JSON.stringify(r.result).length;
  assert.ok(size <= LIST_MAX, `tools/list: ${size} characters, over ${LIST_MAX}`);
  assert.deepEqual(r.result.tools.map(t => t.name), list.filter(t => SETS[0].tools.includes(t.name)).map(t => t.name));
});

test('#5520 each tool set under its budget', () => {
  const over = SETS.map(s => [s.name, JSON.stringify({ tools: list.filter(t => s.tools.includes(t.name)) }).length, s.name === 'core' ? CORE_MAX : SET_MAX]).filter(([, n, max]) => n > max);
  assert.deepEqual(over, [], `over their budgets (${SET_MAX} characters, the core set ${CORE_MAX})`);
});

test('#4752 each tool\'s description and each argument\'s short', () => {
  const long = [];
  const walk = (s, where) => {
    if (!s || typeof s !== 'object') return;
    if (typeof s.description === 'string' && s.description.length > ARG_MAX) long.push(`${where}: ${s.description.length}`);
    for (const [k, v] of Object.entries(s.properties || {})) walk(v, `${where}.${k}`);
    if (s.items) walk(s.items, `${where}[]`);
    for (const a of s.anyOf || []) walk(a, `${where}|`);
    if (typeof s.additionalProperties === 'object') walk(s.additionalProperties, `${where}{}`);
  };
  for (const t of list) {
    if (t.description.length > TOOL_MAX) long.push(`${t.name}: ${t.description.length}`);
    for (const [k, v] of Object.entries(t.inputSchema.properties || {})) walk(v, `${t.name}.${k}`);
  }
  assert.deepEqual(long, [], `over ${TOOL_MAX} (a tool) or ${ARG_MAX} (an argument) characters`);
});
