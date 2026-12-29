// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A project shared live (#11643): the firmware a build makes in its device's folder, <device>/build/<name>.hex, is shared, a
// follower's Try it running it (a follower builds nothing); its other files (a .uf2's bytes) and the project's build/ are
// not. On this computer's own server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { closable } from './server-close.js';
import { mcpTools } from './mcp-tools.js';
import { followRoom } from '../core/collab-client.js';
import { docProject, docFile } from '../core/collab-doc.js';
import { parseFollowLink, relayUrl } from '../core/collab-link.js';
import { readBenchModel } from '../core/bench-doc.js';
import { systemInputs } from '../core/bench-run.js';

let tmp, base, closeSrv;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-collab-firmware-'));
  const { createApp, tokenFile } = await import('../server/server.js');
  const srv = (await createApp({ host: '127.0.0.1', token: 'tok' })).listen(0, '127.0.0.1');
  closeSrv = closable(srv);
  await new Promise(r => srv.once('listening', r));
  base = `http://127.0.0.1:${srv.address().port}`;
  fs.mkdirSync(path.dirname(tokenFile(srv.address().port)), { recursive: true });
  fs.writeFileSync(tokenFile(srv.address().port), 'tok');
});
after(async () => {
  await (await import('../server/mcp-collab.js')).endCollab();
  await closeSrv();
  fs.rmSync(tmp, { recursive: true, force: true });
});
const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle);
const P = await import('../server/projects.js');

test('#11643 shared live: a device\'s built .hex at the follower, whose run takes it; its .uf2 and the project\'s build/ not', async () => {
  const BENCH = 'bench.circ.json', HEX = 'uno/build/uno.hex', text = ':020000000895610\n:00000001FF\n'.replace('0895610', '0895' + '61');
  await ok('new_project', { name: 'p', start: 'multi' });
  await ok('edit_circuit', { project: 'p', path: BENCH, operations: ['uno', 'two'].map((label, i) => ({ op: 'add', type: 'arduino-uno', at: [i * 500, 0], label })) });
  const bench = JSON.parse(await P.readFile('p', BENCH));
  bench.parts[0].firmware = HEX;
  await P.writeFile('p', BENCH, JSON.stringify(bench, null, 2));
  for (const [f, data] of [[HEX, text], ['uno/build/uno.uf2', Buffer.from([0x55, 0x46, 0x32, 0x0a, 0, 0xff, 0xfe, 0x80])], ['build/nodes/uno/x.txt', 'x']]) {
    const at = path.join(P.projectDir('p'), f);
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.writeFileSync(at, data);
  }
  const l = parseFollowLink((await ok('share_project', { project: 'p', name: 'Ana', server: base })).data.link);
  const eva = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, user: { name: 'Eva' } });
  try {
    await eva.ready;
    const { project, fileTree } = docProject(eva.doc);
    assert.deepEqual(fileTree.filter(f => /(^|\/)build\//.test(f)), [HEX]);
    const run = read => {
      const { system, error } = readBenchModel(docFile(eva.doc, BENCH), { path: BENCH, project: project.name });
      assert.equal(error ?? null, null);
      return systemInputs({ ...system, nodes: system.nodes.filter(n => n.id === 'uno') }, { firmware: read, nodeFiles: () => [], projectFiles: () => fileTree });
    };
    const read = async p => { const t = docFile(eva.doc, p); if (t === null) throw new Error(`file '${p}' not found`); return t; };
    const r = await run(read);
    assert.equal(r.error ?? null, null);
    assert.deepEqual([r.firmware.uno.name, r.firmware.uno.data], [HEX, text]);
    // (what it says with no .hex in the share: nothing runs)
    const none = await run(p => { throw new Error(`file '${p}' not found`); });
    assert.match(none.error, /^uno: .*uno\/build\/uno\.hex/);
  } finally { await eva.close(); await ok('share_project', { project: 'p', action: 'stop' }); }
});
