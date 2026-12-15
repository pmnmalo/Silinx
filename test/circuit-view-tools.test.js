// circuit-view-tools.js (#8552): a bench's cables edited in its component view alone, its wires in its parts view alone.
// The toolbar's Cable and Wire as the view is; the tools each view takes; the items Del may delete.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { circuitViewTools, CABLES_THERE } from '../web/js/circuit-view-tools.js';

// an editor's state: its tools (Cable, Wire), its Components button's group and the separator after it
function editor({ bench = true, comp = false, readOnly = false } = {}) {
  const sep = { hidden: false }, group = { hidden: false, nextElementSibling: sep };
  const st = { comp: comp ? {} : null, M: { parts: [], wires: [{ id: 'w1' }], cables: [{ id: 'c1' }] } };
  const tools = { select: { hidden: false }, cable: { hidden: false }, wire: { hidden: false } };
  const vt = circuitViewTools({ tools, compBtn: { parentElement: group }, cables: () => ({ available: () => bench }), readOnly, comp: () => st.comp, M: () => st.M });
  const shown = () => { vt.show(); return { cable: !tools.cable.hidden, wire: !tools.wire.hidden, components: !group.hidden && !sep.hidden }; };
  return { vt, st, shown };
}

test('#8552 a bench\'s parts view: Wire, not Cable; its cables not deleted, its other items are; the cable tool not its', () => {
  const { vt, shown } = editor();
  assert.deepEqual(shown(), { cable: false, wire: true, components: true });
  assert.deepEqual([vt.fits('wire'), vt.fits('cable'), vt.fits('select'), vt.fits('place:led')], [true, false, true, true]);
  assert.equal(vt.locked(), true);
  assert.deepEqual(vt.deletable(['c1', 'w1', 'X1']), ['w1', 'X1']);
  assert.deepEqual(vt.deletable(['c1']), []);
});

test('#8552 a bench\'s component view: Cable in Wire\'s place, its cables deleted, the Wire tool not its', () => {
  const { vt, shown } = editor({ comp: true });
  assert.deepEqual(shown(), { cable: true, wire: false, components: true });
  assert.deepEqual([vt.fits('wire'), vt.fits('cable'), vt.fits('select')], [false, true, true]);
  assert.equal(vt.locked(), false);
  assert.deepEqual(vt.deletable(['c1', 'X1']), ['c1', 'X1']);
});

test('#8552 the view flipped: the toolbar follows it', () => {
  const { st, shown } = editor();
  st.comp = {};
  assert.deepEqual(shown(), { cable: true, wire: false, components: true });
  st.comp = null;
  assert.deepEqual(shown(), { cable: false, wire: true, components: true });
});

test('#8552 a circuit that is no bench of several devices: Wire, no Cable, no Components; nothing locked (as before)', () => {
  const { vt, shown } = editor({ bench: false });
  assert.deepEqual(shown(), { cable: false, wire: true, components: false });
  assert.equal(vt.locked(), false);
  assert.deepEqual(vt.deletable(['c1', 'w1']), ['c1', 'w1']);
});

test('#8552 a read-only bench\'s component view: no Cable (nothing edited), no Wire', () => {
  const { shown } = editor({ comp: true, readOnly: true });
  assert.deepEqual(shown(), { cable: false, wire: false, components: true });
});

test('#8552 the console\'s line says where cables are edited', () => {
  assert.equal(CABLES_THERE, 'Cables are edited in the Components view: Components, on the toolbar');
});
