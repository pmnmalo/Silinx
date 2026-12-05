// The micro80 example's warnings under ISE (test/ise-micro80-warnings.mjs, #2688): the lists the ISE tests compare with
// what ISE says, sorted and deduplicated as they sort ISE's lines, so a list out of order fails here and not on the ISE machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { micro80S3eWarnings, micro80S3aWarnings, MICRO80_S6_WARNINGS, MICRO80_LX9_WARNINGS, MICRO80_CPU_LINE } from './ise-micro80-warnings.mjs';

const asIseSorts = list => [...new Set(list.map(l => l.replace(/\s+/g, ' ').trim()))].sort();

test('the Spartan-3E list: 38 warnings of XST, sorted, the top\'s unconnected ports in the folder given', () => {
  for (const dir of ['/work/src/src', '/work/src']) {
    const list = micro80S3eWarnings(dir);
    assert.equal(list.length, 38);
    assert.deepEqual(list, asIseSorts(list));
    assert.ok(list.every(l => l.startsWith('WARNING:Xst:')));
    const ports = list.filter(l => l.startsWith('WARNING:Xst:753 '));
    assert.deepEqual(ports.map(l => /port '(\w+)'/.exec(l)[1]), ['fetch', 'halt', 'inta', 'inte', 'rd', 'vma']);
    assert.ok(ports.every(l => l.includes(`"${dir}/micro80_top.vhd" line ${MICRO80_CPU_LINE}:`)));
  }
});

test('the Spartan-6 list: 23 warnings of XST, map and par, sorted, no path in them', () => {
  assert.equal(MICRO80_S6_WARNINGS.length, 23);
  assert.deepEqual(MICRO80_S6_WARNINGS, asIseSorts(MICRO80_S6_WARNINGS));
  assert.deepEqual([...new Set(MICRO80_S6_WARNINGS.map(l => /^WARNING:(\w+):/.exec(l)[1]))], ['Par', 'PhysDesignRules', 'Xst']);
  assert.ok(!MICRO80_S6_WARNINGS.some(l => l.includes('/work/')));
});

// (#7376) XST's unconnected ports are on the light8080 instance's line of the example's top as it is (it moved with its
// generic map, #7065); the microcode ROM in a block RAM: three of its unused bits no longer reported, on any part (the
// top's cpu/ucode_25, light8080's ucode_12 and ucode_13; the instance's, in block <cpu>, still are)
test('#7376 the lists follow micro80\'s top: the light8080 instance\'s line, its ROM in a block RAM (three ucode bits gone)', () => {
  const top = fs.readFileSync(new URL('../examples/micro80-fpga/src/micro80_top.vhd', import.meta.url), 'utf8').split('\n');
  assert.match(top[MICRO80_CPU_LINE - 1], /^\s*cpu: entity work\.light8080$/);
  assert.match(top[MICRO80_CPU_LINE], /generic map \( UCODE_ROM_STYLE => "block" \)/);
  for (const list of [micro80S3eWarnings('/work/src'), MICRO80_S6_WARNINGS, MICRO80_LX9_WARNINGS]) {
    assert.ok(!list.some(l => /<cpu\/ucode_25> .* block <micro80_top>|<ucode_1[23]> .* block <light8080>/.test(l)));
    assert.equal(list.filter(l => /<ucode_(12|13|25)> .* block <cpu>/.test(l)).length, 3);
  }
});

// (#7376) the Spartan-3A's: the Spartan-3E's and map's 29 dangling data inputs of the ROM's block RAM, DIA0..31 but its
// unused bits 12, 13 and 25, sorted among them as ISE sorts its lines
test('#7376 the Spartan-3A list: the Spartan-3E\'s 38 and 29 dangling pins DIA0..31 (not 12, 13, 25), sorted', () => {
  const list = micro80S3aWarnings('/work/src/src');
  assert.equal(list.length, 67);
  assert.deepEqual(list, asIseSorts(list));
  assert.deepEqual(list.filter(l => !l.startsWith('WARNING:PhysDesignRules:')), micro80S3eWarnings('/work/src/src'));
  const pins = list.filter(l => l.startsWith('WARNING:PhysDesignRules:812 - Dangling pin <DIA')).map(l => +/<DIA(\d+)>/.exec(l)[1]).sort((a, b) => a - b);
  assert.deepEqual(pins, [...Array(32).keys()].filter(n => ![12, 13, 25].includes(n)));
  assert.ok(list.every(l => !/^WARNING:PhysDesignRules:812/.test(l) || / on$/.test(l)));
});
