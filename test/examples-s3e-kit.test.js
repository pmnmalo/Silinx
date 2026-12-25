// The examples built by the Silinx toolchain on the Spartan-3E Starter Kit (#8958, #8997; the Nexys2-500's XC3S500E-FG320, its
// builds in test/examples-nexys2.test.js; each file within a test file's 15 minutes): test/examples-boards-lib.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, S3E_KIT_TARGETS, exampleUcf } from './examples-lib.mjs';
import { boardTests } from './examples-boards-lib.mjs';
import { S3E_HEADER_BITS } from './s3e-header-warnings.mjs';
import { parseUcf } from '../packages/silinx-fpga/src/ucf.js';
import { findBoard } from '../core/devices.js';

boardTests(['s3e-starter']);

// (#8997) before its headers were in its description, eleven examples had ports with no pin on the kit, which its build refuses
test('#8997 the examples\' ports on the Spartan-3E Starter Kit: every one on a pin, the display on J1, J2 and J4, the rest on the FX2 connector', () => {
  assert.deepEqual(S3E_KIT_TARGETS, [{ board: 's3e-starter' }]);
  assert.deepEqual(Object.keys(S3E_HEADER_BITS), EXAMPLES);
  const res = findBoard('s3e-starter').resources, at = Object.fromEntries(res.filter(r => r.group === 'Headers').flatMap(r => r.pins.map((p, i) => [p, r.names?.[i] ?? `${r.name}<${i}>`])));
  for (const name of EXAMPLES) {
    const { text, unmatched } = exampleUcf(name, { board: 's3e-starter' });
    assert.deepEqual(unmatched, [], name);
    const a = parseUcf(text).assignments, locs = Object.values(a).map(x => x.loc).filter(Boolean);
    assert.equal(new Set(locs).size, locs.length, `${name}: no pin twice`);
    const onHeaders = Object.entries(a).filter(([, x]) => at[x.loc]).map(([net, x]) => `${net} ${at[x.loc]}`).sort();
    assert.deepEqual(onHeaders, S3E_HEADER_BITS[name].map(b => b.join(' ')).sort(), name);
  }
});
