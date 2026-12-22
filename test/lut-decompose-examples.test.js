// The few-input decomposition on Silinx's examples (#9250, scripts/lut-decompose-examples.mjs): the logic of an iCE40
// netlist cut at its registers and carry chains, its constant pins folded, and its levels counted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { levels, logicBetweenCuts } from '../scripts/lut-decompose-examples.mjs';

const lut = (init, i, o) => ({ type: 'SB_LUT4', parameters: { LUT_INIT: init.toString(2).padStart(16, '0') }, port_directions: { I0: 'input', I1: 'input', I2: 'input', I3: 'input', O: 'output' },
  connections: { I0: [i[0]], I1: [i[1]], I2: [i[2]], I3: [i[3]], O: [o] } });

test('the logic between the cuts: LUTs that read a carry kept out, constants folded, registers\' pins the outputs', () => {
  const mod = { ports: { a: { direction: 'input', bits: [2, 3] }, y: { direction: 'output', bits: [8] } }, cells: {
    and: lut(0x8888, [2, 3, '0', '0'], 5),                      // (I0 and I1)
    not: lut(0x5555, [5, '0', '0', '0'], 6),
    ff: { type: 'SB_DFF', port_directions: { D: 'input', C: 'input', Q: 'output' }, connections: { D: [6], C: [2], Q: [7] } },
    carry: { type: 'SB_CARRY', port_directions: { I0: 'input', I1: 'input', CI: 'input', CO: 'output' }, connections: { I0: [7], I1: ['0'], CI: ['1'], CO: [9] } },
    sum: lut(0x6666, [7, '0', '0', 9], 8),
  } };
  const { net, kept } = logicBetweenCuts(mod);
  assert.equal(kept, 1, 'the sum reads the carry');
  assert.deepEqual(net.outputs, ['n6'], 'what the register reads; y is the sum\'s');
  assert.deepEqual(net.inputs, ['n2', 'n3']);
  assert.deepEqual(net.nodes.get('n5'), { ins: ['n2', 'n3'], tt: [0, 0, 0, 1] });
  assert.deepEqual(net.nodes.get('n6'), { ins: ['n5'], tt: [1, 0] });
  assert.equal(levels(net), 2);
});

test('a LUT with a pin at 1 and a pin twice', () => {
  const mod = { ports: { y: { direction: 'output', bits: [4] } }, cells: { x: lut(0x8000, [2, 2, 3, '1'], 4) } };
  assert.deepEqual(logicBetweenCuts(mod).net.nodes.get('n4'), { ins: ['n2', 'n3'], tt: [0, 0, 0, 1] });
});
