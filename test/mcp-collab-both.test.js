// Two editors' changes of one value at the same moment, at the owner's disk (#9379, server/mcp-collab.js share_project),
// over a real room and folder: a state diagram's inputs, a circuit's parts under one id, an emoji replaced (#9378).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { closable } from './server-close.js';
import { followRoom } from '../core/collab-client.js';
import { docFile, editFile } from '../core/collab-doc.js';
import { drawingModel, putDrawing } from '../core/collab-model.js';
import { parseFollowLink, relayUrl } from '../core/collab-link.js';

const until = async (fn, what, ms = 8000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await new Promise(r => setTimeout(r, 20)); } };
let tmp, base, closeSrv;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-collab-both-'));
  const { createApp, tokenFile } = await import('../server/server.js');
  const app = await createApp({ host: '127.0.0.1', token: 'tok-mcp' });
  const srv = app.listen(0, '127.0.0.1');
  closeSrv = closable(srv);
  await new Promise(r => srv.once('listening', r));
  base = `http://127.0.0.1:${srv.address().port}`;
  fs.mkdirSync(path.dirname(tokenFile(srv.address().port)), { recursive: true });
  fs.writeFileSync(tokenFile(srv.address().port), 'tok-mcp');
});
after(async () => {
  await (await import('../server/mcp-collab.js')).endCollab();
  await closeSrv();
  fs.rmSync(tmp, { recursive: true, force: true });
});
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const ok = async (name, args) => {
  const { result: r } = await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } });
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
};

test('#9379 #9378 two editors add an input, and a part of one id, at the same moment, 5 times: both in the owner\'s files and at each editor\'s; an emoji whole; no warnings', async () => {
  const FSM = 'basys2/src/traffic.fsm.json', CIRC = 'bench/both.circ.json', TOP = 'basys2/src/timer.vhd';
  await ok('new_project_from_example', { name: 'both', example: 'traffic-fpga' });
  const at = p => path.join(P.projectDir('both'), p), read = p => fs.readFileSync(at(p), 'utf8');
  fs.mkdirSync(at('bench'), { recursive: true });
  fs.writeFileSync(at(CIRC), JSON.stringify({ version: 1, name: 'both', parts: [], wires: [] }, null, 2));
  fs.writeFileSync(at(TOP), `-- 😀\n${read(TOP)}`);
  const { data } = await ok('share_project', { project: 'both', name: 'Ana', server: base, editors: true });
  const l = parseFollowLink(data.editLink), eds = [];
  try {
    for (const name of ['Rui', 'Eva']) {
      const f = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, sign: l.sign, user: { name }, WebSocket });
      eds.push(f);
      await f.ready;
      await until(() => f.listed, 'listed');
    }
    const change = (f, p, fn) => { const m = drawingModel(f.doc, p).model, mine = structuredClone(m); fn(mine); putDrawing(f.doc, p, mine, { base: m, client: f.doc.clientID }); };
    const inputs = m => m.inputs.map(x => x.name).sort(), first = inputs(JSON.parse(read(FSM))), want = [...first];
    for (let i = 0; i < 5; i++) {
      const [a, b] = i % 2 ? [...eds].reverse() : eds;
      change(a, FSM, m => m.inputs.push({ name: `ra${i}` }));
      change(b, FSM, m => m.inputs.push({ name: `eb${i}` }));
      change(a, CIRC, m => m.parts.push({ id: `U${2 * i + 1}`, type: '7404', x: 20 * i, y: 0 }));
      change(b, CIRC, m => m.parts.push({ id: `U${2 * i + 1}`, type: '7408', x: 20 * i, y: 20 }));
      const smile = i % 2 ? '😀' : '😁';
      editFile(a.doc, TOP, docFile(a.doc, TOP).replace(/^-- .*\n/, `-- ${smile}\n`));
      want.push(`ra${i}`, `eb${i}`);
      const count = 2 * i + 2;
      await until(() => inputs(JSON.parse(read(FSM))).length === want.length && JSON.parse(read(CIRC)).parts.length === count && read(TOP).startsWith(`-- ${smile}\n`), `round ${i} on the owner's disk`);
      await until(() => eds.every(f => drawingModel(f.doc, FSM).model.inputs.length === want.length && drawingModel(f.doc, CIRC).model.parts.length === count), `round ${i} at the editors'`);
      assert.deepEqual(inputs(JSON.parse(read(FSM))), [...want].sort());
      const parts = JSON.parse(read(CIRC)).parts;
      assert.deepEqual([new Set(parts.map(p => p.id)).size, parts.filter(p => p.type === '7404').length], [count, i + 1]);
    }
    assert.deepEqual((await ok('share_project', { project: 'both', action: 'status' })).data.warnings, []);
  } finally { for (const f of eds) await f.close(); }
});
