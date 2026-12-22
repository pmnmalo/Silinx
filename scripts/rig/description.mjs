// The test rig's description (#1830, docs/TEST-RIG.md): which board, which serial number, which wires. A file of this
// computer's, ~/.silinx/rig.json (the configuration folder, SILINX_CONFIG_DIR's), never in the repository: a serial number,
// a port or an address stays out of it, of GitHub and of the reports (redactor).
//
//   { "version": 1,
//     "boards": [{ "id": "uno-1", "board": "arduino-uno", "serial": "…", "port": "…", "serialPort": "…", "bootMs": 2500 }],
//     "wires": [{ "a": "uno-1.D1", "b": "nucleo-1.PA10" }] }
//
// A board: its name on the rig, Silinx's board id, and what tells it from the others: its USB serial number, or its port
// (a board with no serial number of its own); serialPort: its serial port when it is another USB device's (a USB-UART
// adapter's); bootMs: from its port's opening to its program running. wires: the jumper wires between the boards.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mcuBoard } from '../../core/bench-doc.js';
import { BOARDS } from '../../core/boards.js';

const ID = /^[a-z][a-z0-9-]*$/;
const BOARD_KEYS = ['id', 'board', 'serial', 'port', 'serialPort', 'bootMs'];
const text = (v) => typeof v === 'string' && v.trim() !== '';

/** The rig's file on this computer. */
export const rigFile = (env = process.env) => path.join(env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx'), 'rig.json');

/** Whether Silinx has the board `id` (a microcontroller's or an FPGA's). */
const knownBoard = (id) => !!mcuBoard(id) || BOARDS.some((b) => b.id === id);

/** A rig's description read from its JSON: { boards, wires }; throws an Error naming everything that is wrong. */
export function readRig(json) {
  let j;
  try { j = JSON.parse(json); } catch (e) { throw new Error(`the rig's description is not JSON: ${e.message}`); }
  if (j?.version !== 1) throw new Error(`the rig's description: version 1 expected, not ${JSON.stringify(j?.version ?? null)}`);
  const wrong = [], ids = new Set(), keys = new Map();
  const boards = Array.isArray(j.boards) ? j.boards : [];
  if (!boards.length) wrong.push('boards: a list of one board or more');
  boards.forEach((b, i) => {
    const at = `boards[${i}]`;
    if (!ID.test(b?.id ?? '')) { wrong.push(`${at}: id, its name on the rig (lower-case letters, digits, hyphens)`); return; }
    if (ids.has(b.id)) wrong.push(`${at}: two boards named ${b.id}`);
    ids.add(b.id);
    for (const k of Object.keys(b)) if (!BOARD_KEYS.includes(k)) wrong.push(`${b.id}: no setting '${k}' (${BOARD_KEYS.join(', ')})`);
    if (!knownBoard(b.board)) wrong.push(`${b.id}: Silinx has no board '${b.board}'`);
    // (never "any board of its kind": the rig writes on the boards it names only)
    if (!text(b.serial) && !text(b.port)) wrong.push(`${b.id}: its serial number (serial), or its port`);
    if (b.bootMs != null && !(Number.isInteger(b.bootMs) && b.bootMs >= 0 && b.bootMs <= 15000)) wrong.push(`${b.id}: bootMs, 0 to 15000`);
    const key = b.serial || b.port;
    if (key && keys.has(key)) wrong.push(`${b.id}: the same serial number or port as ${keys.get(key)}`);
    if (key) keys.set(key, b.id);
  });
  const wires = Array.isArray(j.wires) ? j.wires : [];
  wires.forEach((w, i) => {
    for (const end of ['a', 'b']) {
      const m = /^([^.]+)\.(\S+)$/.exec(w?.[end] ?? '');
      if (!m) wrong.push(`wires[${i}]: ${end}, a board's pin (uno-1.D1)`);
      else if (!ids.has(m[1])) wrong.push(`wires[${i}]: no board '${m[1]}' on the rig`);
    }
  });
  if (wrong.length) throw new Error(`the rig's description:\n${wrong.map((w) => `  ${w}`).join('\n')}`);
  return { boards, wires };
}

/** The rig described in `file`, or an Error saying how to make one. */
export function loadRig(file = rigFile()) {
  let json;
  try { json = fs.readFileSync(file, 'utf8'); } catch (e) {
    throw new Error(e.code === 'ENOENT' ? `no rig on this computer (${file}): describe its boards there (docs/TEST-RIG.md), or run it with --dry-run` : e.message);
  }
  return readRig(json);
}

/** Text fit for a report others read: the rig's serial numbers and ports, any other device's that a programmer named, and
 *  this computer's folders taken out. */
export function redactor(rig, folders = {}) {
  const swaps = [];
  for (const b of rig.boards) for (const k of ['serialPort', 'port', 'serial']) if (text(b[k])) swaps.push([b[k], `<${b.id}'s ${k === 'serial' ? 'serial number' : 'port'}>`]);
  for (const [dir, name] of Object.entries({ ...folders, [os.homedir()]: '~' })) if (dir) swaps.push([dir, name]);
  // (the longest first: a port that holds a serial number, a folder inside another)
  swaps.sort((a, b) => b[0].length - a[0].length);
  return (s) => swaps.reduce((t, [from, to]) => t.replaceAll(from, to), String(s))
    .replace(/(USB [\da-f]{4}:[\da-f]{4}, serial )(?!<)[^\s,;()]+/g, '$1<not said>')
    .replace(/\b(serial(?: number)?|SN:) ?(?!<|number\b)([\w:.&-]*\d[\w:.&-]*)/g, '$1 <not said>')
    .replace(/\/dev\/[\w.-]+|\bCOM\d+\b/g, '<a port>');
}
