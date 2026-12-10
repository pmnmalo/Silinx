// Test helper (not a test file, #7984): a Basys2 on the bench of a project of several devices, a Terminal beside it (the
// project of #7984 said it was a System; its bench says it since #7925 A3): blinky-fpga's made by the local server's store (`P`: server/projects.js), its silinx.json's
// profile 'system', its constraints and its board null, its top none, its settings on its bench's part (format 5).
import fs from 'node:fs';
import path from 'node:path';

export async function loneBasys2System(P, name) {
  await P.createProject({ name, template: 'blinky-fpga', board: 'basys2' });
  const file = path.join(P.projectDir(name), 'silinx.json'), j = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...j, profile: 'system', top: '', constraints: null, board: null }, null, 2));
  // (no project type since #7925 A3: what makes it several devices is its bench, a Terminal placed beside its Basys2)
  const bf = path.join(P.projectDir(name), 'bench.circ.json'), b = JSON.parse(fs.readFileSync(bf, 'utf8'));
  fs.writeFileSync(bf, JSON.stringify({ ...b, parts: [...b.parts, { id: 'T1', type: 'terminal', x: 400, y: 0, label: 'term' }] }, null, 2));
}
