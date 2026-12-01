// The Try it of a bench's board part, in its Properties (#6651: the Circuit editor's node Try it, as the Design pane's
// node row's). Loaded with the Circuit editor's Properties (web/js/circuit-node-props.js): it imports nothing of the
// application's, its node's Try it (web/js/node-try-ui.js) loaded on its first click.
import { h } from './ui.js';
import { boardNodeId } from '/core/system-circuit.js';

/** The Try it row of the part `p` (`d` its definition, `kind` its node's kind: 'fpga' or 'mcu'), as `field(label, el)`
 *  lays a field out. */
export function nodeTryRow(p, d, kind, field) {
  const btn = h('button', { type: 'button', class: 'btn circ-node-try', title: 'Try it this node alone: a routine or a function of its program called, or its top module\'s drawing simulated live',
    onclick: async () => (await import('./node-try-ui.js')).tryPart(boardNodeId(p), { kind, board: d.board, module: p.module, firmware: p.firmware, lang: p.lang, runtime: p.runtime }) }, 'Try it');
  return field('', btn);
}
