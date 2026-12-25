// The MCP server's protocol rules (#4752, server/mcp-protocol.js, server/mcp-aliases.js, server/mcp-args.js): the versions
// it speaks (an unknown one answered with the newest), JSON-RPC batches in 2025-03-26 only, initialize before any request
// but ping, a message's size (one line, never read whole past its limit), a renamed argument's old name accepted and said
// deprecated, a string's length and pattern checked; on the server's streams too (serveMcp).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { PROTOCOL_VERSIONS, MAX_LINE, negotiate, sessionRefusal, readLines } from '../server/mcp-protocol.js';
import { ALIASES, withAliases } from '../server/mcp-aliases.js';
import { schemaErrors } from '../server/mcp-args.js';

test('#4752 the versions: the one asked when spoken, else the newest', () => {
  assert.deepEqual(PROTOCOL_VERSIONS, ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']);
  for (const v of PROTOCOL_VERSIONS) assert.equal(negotiate(v), v);
  for (const v of ['1999-01-01', undefined, 42]) assert.equal(negotiate(v), '2025-11-25');
});

test('#4752 the session\'s refusals: initialize first (ping allowed), batches only in 2025-03-26, an empty batch', () => {
  const fresh = {};
  assert.deepEqual(sessionRefusal({ jsonrpc: '2.0', id: 1, method: 'tools/call' }, fresh), { code: -32002, message: 'not initialized: send initialize first' });
  assert.deepEqual(sessionRefusal({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, fresh).code, -32002);
  for (const method of ['initialize', 'ping']) assert.equal(sessionRefusal({ jsonrpc: '2.0', id: 1, method }, fresh), null, method);
  assert.equal(sessionRefusal({ jsonrpc: '2.0', method: 'notifications/initialized' }, fresh), null);
  const batch = [{ jsonrpc: '2.0', id: 1, method: 'ping' }];
  assert.match(sessionRefusal(batch, fresh).message, /^not initialized/);
  assert.match(sessionRefusal(batch, { initialized: true, protocolVersion: '2025-06-18' }).message, /^batches are not part of protocol version 2025-06-18 \(2025-03-26's only\)/);
  assert.match(sessionRefusal(batch, { initialized: true, protocolVersion: '2025-11-25' }).message, /2025-11-25/);
  assert.equal(sessionRefusal(batch, { initialized: true, protocolVersion: '2025-03-26' }), null);
  assert.deepEqual(sessionRefusal([], { initialized: true, protocolVersion: '2025-03-26' }), { code: -32600, message: 'invalid request: an empty batch' });
  assert.equal(sessionRefusal({ jsonrpc: '2.0', id: 2, method: 'tools/call' }, { initialized: true, protocolVersion: '2025-06-18' }), null);
});

test('#4752 readLines: lines split across chunks, CR LF, the last line with no LF; a line past the limit skipped and said once', async () => {
  const input = new PassThrough(), lines = [];
  let long = 0, ended;
  const end = new Promise(r => { ended = r; });
  readLines(input, { onLine: l => lines.push(l), onTooLong: () => long++, onEnd: ended, max: 10 });
  input.write('ab');
  input.write('c\r\nde\n');
  input.write('0123456789X');   // (past 10, no LF yet: skipped)
  input.write('YZ more of it\nok\n');
  input.write('0123456789012\nlast');   // (past 10 in one chunk)
  input.end();
  await end;
  assert.deepEqual(lines, ['abc', 'de', 'ok', 'last']);
  assert.equal(long, 2);
  assert.ok(MAX_LINE >= 16 * 1024 * 1024, 'a large source still fits');
});

test('#4752 #7925 the deprecated arguments: the old name\'s value given to the new one, said; both given or a wrong value refused; a project type\'s, none (no alias)', () => {
  // (a table of the old form, the mechanism's: no tool has one now, the last ones a project type's, removed, #7925 A2c)
  const T = [{ tool: 'new_project', from: 'old', to: 'start', schema: { type: 'boolean' }, value: v => (v ? 'circuit' : 'single'), since: '#1', how: 'true is start circuit' }];
  const np = { name: 'new_project' };
  assert.deepEqual(withAliases(np, { name: 'a', old: true }, T), { args: { name: 'a', start: 'circuit' }, warnings: ['WARNING: old is deprecated (#1): give start (true is start circuit).'] });
  assert.equal(withAliases(np, { name: 'a', start: 'single', old: true }, T).error, 'new_project: give start, not old too (old is start\'s deprecated alias)');
  assert.equal(withAliases(np, { name: 'a', old: 'yes' }, T).error, 'new_project: old: true or false');
  // (another tool's argument of that name: not an alias of its)
  assert.deepEqual(withAliases({ name: 'list_projects' }, { old: true }, T), { args: { old: true }, warnings: [] });
  // (design_only, kind, profile, mode: none an alias now, each an unknown argument of its tool)
  assert.deepEqual(ALIASES, []);
  assert.deepEqual(withAliases(np, { name: 'a', design_only: true, profile: 'logic', mode: 'board', kind: 'design' }), { args: { name: 'a', design_only: true, profile: 'logic', mode: 'board', kind: 'design' }, warnings: [] });
});

test('#4752 a string\'s length and pattern checked', () => {
  const S = { type: 'string', minLength: 1, maxLength: 5, pattern: '^[a-z]+$' };
  assert.deepEqual(schemaErrors('abc', S, 'x'), []);
  assert.deepEqual(schemaErrors('', S, 'x'), ['x: at least 1 character(s)']);
  assert.deepEqual(schemaErrors('abcdef', S, 'x'), ['x: at most 5 character(s)']);
  assert.deepEqual(schemaErrors('ab1', S, 'x'), ['x: matching ^[a-z]+$']);
  // (only a string's: a number's length is none)
  assert.deepEqual(schemaErrors(123456, { type: ['string', 'number'], maxLength: 2 }, 'x'), []);
});

test('#10767 program_board and serial_terminal take device, not node, its old name: refused as any unknown argument', async () => {
  const { BOARD_TOOLS } = await import('../server/mcp-board.js');
  for (const name of ['program_board', 'serial_terminal']) {
    const { inputSchema } = BOARD_TOOLS.find((x) => x.name === name);
    assert.deepEqual([schemaErrors({ project: 'p', device: 'uno' }, inputSchema), schemaErrors({ project: 'p', node: 'uno' }, inputSchema)], [[], ['unknown node']], name);
  }
});
