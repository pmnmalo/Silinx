// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a C function of a PIC24 on the local server (#6652, core/try-c-pic24.js): XC16 is not in the browser, so the
// code editor's Try it (POST /projects/:p/try-c) and the MCP's try_it build here, with the XC16 Compile Firmware
// uses (server/xc16-compile.js detectXc16: this computer's, or its image in Docker or on the ISE machine), a trusted
// project's only when it is Microchip's (a compiler of this computer run on its text, #2830; Silinx's in WebAssembly any
// project's, as its Build, #7946, #9167). The node's C and assembly (its file as the editor has it, when
// given) copied into build/nodes/<id>/try/src/ (its firmware's build folder left as it is), the caller beside them,
// built by xc16TryCommands to out/<id>.elf and its .hex; the function called on the emulated PIC24.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { buildFolder } from './build-folder.js';
import { relInNode } from '../core/bench-layout.js';
import { isXc16, nodeProgram, pic24FileOf, xc16Messages, xc16TryCommands } from '../core/xc16-compile.js';
import { TRY_HARNESS, TRY_PIC24_CYCLES, tryPic24Function } from '../core/try-c-pic24.js';

// the node's sources (`texts`: path → text) and the caller written into a fresh build folder; its path
async function tryDir(name, node, texts, harness) {
  const root = await buildFolder(name, `build/nodes/${node.id}/try`);
  await fs.rm(root, { recursive: true, force: true });
  for (const [f, text] of Object.entries(texts)) {
    const to = P.safeJoin(root, path.join('src', relInNode(f, node.id)));
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.writeFile(to, text);
  }
  await fs.mkdir(path.join(root, 'out'), { recursive: true });
  await fs.writeFile(path.join(root, TRY_HARNESS), harness);
  return root;
}

// the program built with the caller `harness`: { ok, elf, hex, log (XC16's errors and warnings, by the project's file) }
async function build(name, node, prog, texts, harness, tool) {
  const { runXc16 } = await import('./xc16-compile.js');
  const root = await tryDir(name, node, texts, harness);
  const units = prog.units.map(f => `src/${relInNode(f, node.id)}`);
  const text = [], quiet = { cancelled: false, procs: new Set(), log: l => text.push(String(l)) };
  const code = await runXc16(quiet, { name, node, root, tool, commands: xc16TryCommands, device: prog.device, units, harness: TRY_HARNESS, remoteTag: 'xc16try' }, l => text.push(l));
  const { errors, warnings } = xc16Messages(text.join('\n'), p => pic24FileOf(p, root, node.id));
  const log = [...errors, ...warnings].join('\n');
  if (code !== 0) return { ok: false, log: log || `ERROR: XC16 failed (exit code ${code}): ${text.filter(l => l.trim()).slice(-2).join(' ').slice(0, 300)}` };
  const elf = await fs.readFile(path.join(root, 'out', `${node.id}.elf`)).catch(() => null);
  const hex = await fs.readFile(path.join(root, 'out', `${node.id}.hex`), 'utf8').catch(() => null);
  if (!elf || hex == null) return { ok: false, log: `ERROR: XC16 made no out/${node.id}.elf and .hex` };
  return { ok: true, elf: new Uint8Array(elf), hex, log };
}

/**
 * The function `fn` of the PIC24 node's C file `file` (a project's path; `text` its text as the editor has it, else
 * the saved one) of the project `name` called with `args` (numbers): tryPic24Function's result ({ …, lines } or
 * { error }), its program built by XC16 (`tool`: detectXc16's, found when not given). Throws an HttpError when it cannot
 * be tried: not trusted, no PIC24 node's file, no XC16.
 */
export async function tryPic24(name, { file, fn, args = [], text = null, maxCycles = TRY_PIC24_CYCLES, tool = null }) {
  const pj = await P.readProject(name);
  const { projectSystemOf } = await import('./bench-plan.js');
  const { model } = await projectSystemOf(name);
  const node = model.nodes.find(n => isXc16(n) && relInNode(file, n.id) != null);
  if (!node) throw new P.HttpError(400, `${file} is in no PIC24's nor dsPIC33's folder of the project '${name}'`);
  if (!/\.c$/i.test(file)) throw new P.HttpError(400, `${file}: a function is tried in its C (a .c file)`);
  const prog = nodeProgram(node, await P.fileTree(name));
  if (prog.error) throw new P.HttpError(400, prog.error);
  const texts = {};
  for (const f of prog.sources) texts[f] = f === file && text != null ? String(text) : await P.readFile(name, f);
  if (!(file in texts)) throw new P.HttpError(404, `no file '${file}' in the project '${name}'`);
  const { detectXc16 } = await import('./xc16-compile.js');
  tool ??= await detectXc16();
  // (Microchip's XC16 of this computer, over ssh or in Docker, an untrusted project's no: its Build's rule, #7946, #9167;
  // Silinx's in WebAssembly runs in its sandbox)
  const refusal = (await import('./avr-compile.js')).nativeRefusal(name, pj, { xc16: tool.available ? tool : null });
  if (refusal) throw new P.HttpError(403, refusal);
  if (!tool.available) throw new P.HttpError(400, `Try it a PIC24's or a dsPIC33's C needs XC16 on the local server or the ISE machine: ${tool.reason}`);
  const files = { [relInNode(file, node.id)]: texts[file] };
  const r = await tryPic24Function({ build: o => build(name, node, prog, texts, o.harness, tool), board: node.board, files, file: relInNode(file, node.id), fn, args, maxCycles });
  return { node: node.id, ...r };
}
