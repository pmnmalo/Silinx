// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's Check for a Chip (#11127, server/mcp.js): a module checked for a chip's flow, as the interface's command
// does it (core/chip-checks.js, the same messages): Check Syntax first, whose errors stop it.
import { toolError, elaborateView, diagLine, diagJson, diagMessage, STR, PROJECT } from './mcp-util.js';
import { makeMessage, messageData } from '../core/message.js';

const PROCESS = 'Check for a Chip';

export const CHIP_TOOLS = [
  {
    name: 'check_chip', title: PROCESS,
    description: 'Check whether a design made for an FPGA can be made as a chip (SKY130 standard cells), as Check for a Chip: refused, a register or a memory whose initial value the reset does not set, a reset made by a power-up counter, an FPGA\'s primitive, an asynchronous load, an output with no driver, too large a written memory; warned of, a written memory (its area), a latch, a three-state signal, a clock made by logic, several resets that together set every register (held together at power-up). Errors and warnings with file and line; the reset used and the multipliers\' areas said. checked false: the reset was not checked to the end (20 s at most), ok is false.',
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
];
