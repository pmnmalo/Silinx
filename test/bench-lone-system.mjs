// Test helper (not a test file, #7984): a Basys2 alone on the bench of a project that says it is a System, as the
// project of #7984 was: blinky-fpga's made by the local server's store (`P`: server/projects.js), its silinx.json's
// profile 'system', its constraints and its board null, its top none, its settings on its bench's part (format 5).
import fs from 'node:fs';
import path from 'node:path';

export async function loneBasys2System(P, name) {
  await P.createProject({ name, template: 'blinky-fpga', board: 'basys2' });
  const file = path.join(P.projectDir(name), 'silinx.json'), j = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...j, profile: 'system', top: '', constraints: null, board: null }, null, 2));
}
