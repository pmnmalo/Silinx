// #12152: share_project's stop with an editor's changes still waiting to be written in the project folder: written first.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { closable } from './server-close.js';
import { followRoom } from '../core/collab-client.js';
import { docFile, editFile } from '../core/collab-doc.js';
import { parseFollowLink, relayUrl } from '../core/collab-link.js';

const until = async (fn, what, ms = 8000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await new Promise(r => setTimeout(r, 20)); } };
let tmp, base, closeSrv;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-collab-stop-'));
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
const { ok } = mcpTools(handle);

test('#12152 share_project stop: what an editor typed and had arrived is in the folder when it answers; status and a second stop as before', async () => {
  const TOP = 'src/top.vhd', word = Array.from({ length: 150 }, (_, i) => `<${i}>`).join('');
  await ok('new_project', { name: 'stop', start: 'circuit' });
  await ok('write_file', { project: 'stop', path: TOP, text: 'entity top is end;\n' });
  const { data } = await ok('share_project', { project: 'stop', name: 'Ana', server: base, editors: true });
  const l = parseFollowLink(data.editLink), eds = [];
  const join = async name => { const f = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, sign: l.sign, user: { name }, WebSocket }); eds.push(f); await f.ready; await until(() => f.listed, 'listed'); return f; };
  try {
    const rui = await join('Rui'), eva = await join('Eva');
    for (let i = 0; i < 150; i++) { editFile(rui.doc, TOP, docFile(rui.doc, TOP) + `<${i}>`); await new Promise(r => setTimeout(r, 2)); }
    await until(() => docFile(eva.doc, TOP).endsWith(word), 'the last key at the other editor');
    const r = await ok('share_project', { project: 'stop', action: 'stop' });
    assert.equal(r.text, "Stopped sharing 'stop': its followers no longer see it.");
    assert.equal(fs.readFileSync(path.join(P.projectDir('stop'), TOP), 'utf8'), `entity top is end;\n${word}`);
    assert.equal((await ok('share_project', { project: 'stop', action: 'status' })).data.shared, false);
  } finally { for (const f of eds) await f.close().catch(() => {}); }
});
