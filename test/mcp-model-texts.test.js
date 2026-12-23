// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's instructions say the project model of #7189 (#7200): each device one top (an FPGA's module, a
// microcontroller's program file), implement_in for a chip of the bench, eject for a drawing's HDL; every tool they name a
// tool of the server. They open with what Silinx is (#7900): the lab, its devices by class, no board's family first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scratchEnv } from './server-helpers.js';

await scratchEnv('silinx-mcp-model-texts-');
const { handle, TOOLS } = await import('../server/mcp.js');

test('#7200 the instructions: each device one top, implement_in, eject; every tool they name the server\'s', async () => {
  const { instructions } = (await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } })).result;
  assert.match(instructions, /set_top \(each device one top: an FPGA's module, a microcontroller's program file, main\.py, a sketch's \.ino, main\.c\)/);
  assert.match(instructions, /a chip of the bench moved into one of its devices: implement_in/);
  assert.match(instructions, /eject \(a drawing's generated HDL made a source of its own\)/);
  // (#7737: the device and signal operations of #7604, #7192 and #7644 named)
  assert.match(instructions, /change_device \(a device of the bench changed for another board or chip, as Change… does\)/);
  assert.match(instructions, /set_device_languages \(the language each kind of device takes when it is placed\)/);
  assert.match(instructions, /rename_signal \(a drawing's signal renamed everywhere/);
  const names = new Set(TOOLS.map((t) => t.name));
  for (const n of ['set_top', 'implement_in', 'eject', 'edit_circuit', 'circuit_parts', 'change_device', 'set_device_languages', 'rename_signal']) assert.ok(names.has(n), n);
});

test('#7900 the instructions open with the lab, its devices by class, not FPGA first; what a project is after it', async () => {
  const { instructions } = (await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } })).result;
  const [what, project] = instructions.split('; ');
  assert.equal(what, 'Silinx: an open digital and embedded systems lab in the browser, for teaching: digital circuits, designs and programs on FPGA, microcontroller and co-design boards (list_devices)');
  assert.match(project, /^a project is what its bench holds, started \(new_project start\) as a circuit /);
  assert.doesNotMatch(instructions, /ISE-like|Spartan-3E|\(dev\)|development build/);
  assert.ok(TOOLS.some((t) => t.name === 'list_devices'));
});
