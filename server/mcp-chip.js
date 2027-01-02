// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's Check for a Chip (#11127, server/mcp.js): a module checked for a chip's flow, as the interface's command
// does it (core/chip-checks.js, the same messages): Check Syntax first, whose errors stop it. And a module's project for a
// chip's flow (#11128, core/chip-export.js), as Export Project (.zip)…'s LibreLane (chip) and Tiny Tapeout (chip) (#11129).
import fs from 'node:fs';
import { toolError, elaborateView, diagLine, diagJson, diagMessage, STR, PROJECT } from './mcp-util.js';
import { makeMessage, messageData } from '../core/message.js';
import { PERIOD, PROCESSES, periodError, periodNote, processOf } from '../core/chip-process.js';
import { LICENCES, TILES } from '../core/tiny-tapeout-fields.js';

const PROCESS = 'Check for a Chip';
/** The flows a chip's project is made for (core/chip-export.js). */
const FLOWS = { librelane: 'a LibreLane project', tinytapeout: 'a Tiny Tapeout project' };

export const CHIP_TOOLS = [
  {
    name: 'check_chip', title: PROCESS,
    description: 'Check whether a design made for an FPGA can be made as a chip (SKY130 standard cells), as Check for a Chip: refused, a register or a memory whose initial value the reset does not set, an output hiding a register no reset sets, a reset made by a power-up counter, an FPGA\'s primitive, an asynchronous load, an output with no driver, too large a written memory; warned of, a written memory (its area), a latch, a three-state signal, a clock made by logic, several resets that together set every register (held together at power-up). Errors and warnings with file and line; the reset used and the multipliers\' areas said. checked false: the reset was not checked to the end (20 s at most), ok is false.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, module: STR('The module to check (default: the project\'s top).'), node: STR('The bench\'s FPGA whose module it is, of several (its own of that name).'),
      reset: STR('The reset input: a one-bit input or a bit of one, rst, btn(0) (default: found, the input that sets the most registers).'),
      active: { type: 'string', enum: ['high', 'low'], description: 'The level the reset is active at (default: found).' },
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ project: name, module: mod, node = null, reset, active }) {
      if (active && !reset) throw toolError('active: the level of a reset (give reset)');
      const view = await elaborateView(name, { top: mod, lint: false, hierarchy: true, device: node, one: true });
      const syntax = view.diags.filter(d => d.severity === 'error');
      let r = { ok: false, unchecked: 'syntax', diags: syntax, notes: [], reset: null, resets: [] };
      if (!syntax.length) {
        const { chipInThread } = await import('./chip-thread.js');
        try { r = await chipInThread(view.srcs, view.top, { reset: reset ? { port: reset, high: active ? active === 'high' : null } : null }); } catch (e) { throw toolError(e.message); }
      }
      const errors = r.diags.filter(d => d.severity === 'error'), warnings = r.diags.filter(d => d.severity !== 'error');
      const lines = [...r.diags.map(diagLine), ...r.notes,
        r.ok ? `Process "${PROCESS}" of <${view.top}> completed successfully${warnings.length ? ` with ${warnings.length} warning(s)` : ''}.`
          : !errors.length ? `Process "${PROCESS}" of <${view.top}> failed: ${r.unchecked}.`
            : `Process "${PROCESS}" of <${view.top}> failed (${errors.length} error(s), ${warnings.length} warning(s)).`];
      const messages = [...r.diags.map(d => diagMessage(d, { process: PROCESS })), messageData(makeMessage({ text: lines.at(-1), severity: r.ok ? 'ok' : 'error', source: 'check', process: PROCESS }))];
      return { untrusted: r.diags.length || r.notes.length ? 'the check\'s messages, which quote the design\'s names and files' : undefined, text: lines.join('\n'),
        data: { project: name, module: view.top, ok: r.ok, checked: !r.unchecked, errors: errors.map(diagJson), warnings: warnings.map(diagJson), notes: r.notes, reset: r.reset && { port: r.reset.name, active: r.reset.high ? 'high' : 'low' }, resets: r.resets.map(x => ({ port: x.name, active: x.high ? 'high' : 'low', ...(x.of ? { sets: x.of } : {}) })), messages }, isError: false };
    },
  },
  {
    name: 'export_chip', title: 'Export a chip\'s project (.zip)',
    description: 'Write a module as a project for a chip\'s flow, a .zip in the exchange folder (the user\'s Downloads, or SILINX_MCP_FOLDER), as Export Project (.zip)…\'s: LibreLane (chip), its flat Verilog, settings and timing constraints; or Tiny Tapeout (chip), its wrapper, pins and Tiny Tapeout\'s own files (title, author, description needed; nothing is submitted). Check Syntax and check_chip run first: with an error, no file; nor when the reset was not checked to the end, but with reset_not_checked. For a design of one clock, or of none.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, module: STR('The module to make a chip of (default: the project\'s top).'), node: STR('The bench\'s FPGA whose module it is, of several (its own of that name).'),
      flow: { type: 'string', enum: Object.keys(FLOWS), description: 'The flow whose project it is (default librelane).' },
      clock_period: { type: 'number', description: `The clock's period, ns (default ${PERIOD}).` },
      process: { type: 'string', enum: PROCESSES.map(p => p.id), description: 'The chip\'s process: those tried (default sky130).' },
      title: STR('Tiny Tapeout: the project\'s title, the user\'s own words.'), author: STR('Tiny Tapeout: the author\'s name, as the user gives it; it is published.'),
      description: STR('Tiny Tapeout: one line on what it does.'), name: STR('Tiny Tapeout: the project\'s top module, tt_um_… (default tt_um_ and the module\'s name).'),
      tiles: { type: 'string', enum: TILES, description: 'Tiny Tapeout: its size, in tiles (default 1x1).' },
      licence: { type: 'string', enum: LICENCES.map(l => l.id), description: 'Tiny Tapeout: the author\'s choice (default apache-2.0); no LICENSE file over a source that names another.' },
      pins: { type: 'object', additionalProperties: { type: 'string' }, description: 'Tiny Tapeout: a port\'s bit and its pin, {"btn(0)": "ui[3]", "rst": "!rst_n"}: ui[0..7] in, uo[0..7] out, uio[0..7] either, rst_n the reset pin, !rst_n its inverse (default: filled in order, the resets on rst_n).' },
      reset_not_checked: { type: 'boolean', description: 'Make the project even if the check of the reset does not finish, marked "reset not checked": only when the user, told so, asks for it (default false).' },
      path: STR('The .zip to write, in the exchange folder: its name (cnt-librelane.zip), a path in it, or an absolute path inside it; it must not exist yet.'),
    }, required: ['project', 'path'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, module: mod, node = null, flow = 'librelane', clock_period: period = PERIOD, process: on = PROCESSES[0].id, reset_not_checked: evenUnchecked = false, path: to, ...own }) {
      if (!Object.hasOwn(FLOWS, flow)) throw toolError(`flow: one of ${Object.keys(FLOWS).join(', ')}`);
      if (periodError(period)) throw toolError(`clock_period: ${periodError(period)}`);
      if (!processOf(on)) throw toolError(`process: one of ${PROCESSES.map(p => p.id).join(', ')}`);
      if (flow !== 'tinytapeout' && Object.keys(own).length) throw toolError(`${Object.keys(own)[0]}: a Tiny Tapeout project's (flow tinytapeout)`);
      const { exchangePath, exchangeDir, writeExchange } = await import('./mcp-transfer.js');
      const file = await exchangePath(to, 'path');
      if (!/\.zip$/i.test(file)) throw toolError(`path: '${to}' is not a .zip`);
      const taken = `'${file}' exists: an export does not replace a file (give another path)`;
      if (fs.existsSync(file)) throw toolError(taken);
      const view = await elaborateView(name, { top: mod, lint: false, hierarchy: true, device: node, one: true });
      let r = { ok: false, diags: view.diags.filter(d => d.severity === 'error'), notes: [] };
      if (!r.diags.length) {
        const { chipInThread } = await import('./chip-thread.js');
        try { r = await chipInThread(view.srcs, view.top, { export: { kind: flow, period: +period, process: on, evenUnchecked: evenUnchecked === true } }); } catch (e) { throw toolError(e.message); }
      }
      const said = [...r.diags.map(diagLine), ...r.notes];
      if (!r.files?.length && !r.plan) {
        const wrong = r.diags.some(d => d.severity === 'error');
        throw toolError(`no file made: <${view.top}>${wrong ? ' cannot be made as a chip' : `: ${r.unchecked}`}\n${said.join('\n')}${wrong ? '' : '\nreset_not_checked: true makes the project all the same, marked "reset not checked": ask the user first.'}`);
      }
      const { MARK, UNCHECKED_NOTE } = await import('../core/chip-unchecked.js');
      let { files } = r, notes = [...(r.unchecked ? [UNCHECKED_NOTE] : []), ...(r.clock ? [periodNote(period)] : [])];
      if (r.plan) {
        const made = (await import('../core/tiny-tapeout.js')).projectOf(r.plan, own);
        if (made.errors.length) throw toolError(`no file made:\n${made.errors.join('\n')}`);
        ({ files, notes } = made);
      }
      const [{ createZip }, { NODE_CODEC }] = await Promise.all([import('../core/zip.js'), import('./impl-routes.js')]);
      const zip = await createZip(files.map(f => ({ path: f.path, data: f.text })), NODE_CODEC);
      await writeExchange(file, zip, { taken });
      return { untrusted: said.length ? 'the check\'s messages, which quote the design\'s names and files' : undefined,
        text: [...said, `Exported <${view.top}> of '${name}' as ${FLOWS[flow]}: ${file} (${zip.length} bytes)${r.unchecked ? `, ${MARK}` : ''}.`, ...notes].join('\n'),
        data: { project: name, flow, module: view.top, checked: !r.unchecked, clock: r.clock, path: file, folder: exchangeDir(), bytes: zip.length, files: files.map(f => f.path), warnings: r.diags.map(diagJson), notes } };
    },
  },
];
