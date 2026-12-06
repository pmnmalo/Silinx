// The examples' FPGA devices on their benches carry the project's VHDL standard (#7544): a device's [VHDL-…] badge (its
// part's vhdlStandard, none VHDL-93) and its modules' (the project's) agree. The VHDL examples are VHDL-2008 (#6841), the
// multi-device ones' parts had none: uart-fpga-pico's fpga showed [VHDL-93] over modules [VHDL-2008].
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXAMPLES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples');
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

test('#7544 every example\'s VHDL FPGA device on its bench has the project\'s VHDL standard', () => {
  const seen = [];
  for (const name of fs.readdirSync(EXAMPLES).sort()) {
    const bench = path.join(EXAMPLES, name, 'bench', 'bench.circ.json');
    if (!fs.existsSync(bench)) continue;
    const std = json(path.join(EXAMPLES, name, 'silinx.json')).vhdlStandard === '2008' ? '2008' : '93';
    for (const p of json(bench).parts.filter((x) => x.lang === 'vhdl')) {
      seen.push(`${name}/${p.label ?? p.id}`);
      assert.equal(p.vhdlStandard === '2008' ? '2008' : '93', std, `${name}: ${p.label ?? p.id}'s VHDL standard is not the project's`);
    }
  }
  // (the multi-device examples with an FPGA in VHDL: the test reads them all)
  for (const s of ['uart-fpga-pico/fpga', 'uart-two-fpga/sender', 'uart-two-fpga/receiver', 'adc-pmod/fpga', 'uart-zynq/zybo']) assert.ok(seen.includes(s), s);
});
