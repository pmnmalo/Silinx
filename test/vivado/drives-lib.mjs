// The drives of LVCMOS33 and LVTTL as Vivado's bitstream has them (#9385): a design with an output at each, its .bit read
// back (readback.js), each pin's drive feature against the one nextpnr's fork writes. Shared by drives.test.js (Vivado's
// .bit) and test/vivado-drives.test.js (the reader, on .bits made here).
// Project X-Ray's database names a feature by the standards and drives that share its bits: LVCMOS33_LVTTL.DRIVE.I12_I16 is
// LVCMOS33 at 12 mA and LVTTL at 16, I12_I8 is LVCMOS33 at 8 and LVTTL at 12 or 8, LVCMOS33.DRIVE.I16 is LVCMOS33's alone.
import fs from 'node:fs';
import path from 'node:path';
import { framesToFeatures, readBitFramesXc7 } from '../../packages/silinx-fpga/src/fpga/xc7/readback.js';

const BOTH = 'LVCMOS33_LVTTL.DRIVE.';
/** The outputs on the Basys 3's pins: [standard, drive in mA (null: none asked, the default, 12), the feature nextpnr's fork
 *  writes (pmnmalo/nextpnr-spartan#74, its ci/drive-features.py), an IOB_Y0's pin, an IOB_Y1's: their bits are not in the
 *  same places]. */
const DRIVES = [
  ['LVCMOS33', 4, `${BOTH}I4`, 'U19', 'U16'],
  ['LVCMOS33', 8, `${BOTH}I12_I8`, 'W18', 'E19'],
  ['LVCMOS33', 12, `${BOTH}I12_I16`, 'U15', 'V19'],
  ['LVCMOS33', 16, 'LVCMOS33.DRIVE.I16', 'V13', 'V14'],
  ['LVCMOS33', null, `${BOTH}I12_I16`, 'V3', 'W3'],
  ['LVTTL', 4, `${BOTH}I4`, 'U3', 'P3'],
  ['LVTTL', 8, `${BOTH}I12_I8`, 'N3', 'P1'],
  ['LVTTL', 12, `${BOTH}I12_I8`, 'W7', 'L1'],
  ['LVTTL', 16, `${BOTH}I12_I16`, 'U8', 'W6'],
  ['LVTTL', 24, 'LVTTL.DRIVE.I24', 'U5', 'V8'],
  ['LVTTL', null, `${BOTH}I12_I8`, 'U7', 'V5'],
];
export const DRIVE_OUTPUTS = DRIVES.flatMap(([standard, drive, feature, ...pins]) => pins.map(pin => ({ standard, drive, feature, pin })))
  .map((o, i) => ({ port: `q[${i}]`, ...o }));

/** Vivado's warnings on the design: its synthesis's, of a top with no logic (its buffers alone: each output is the switch). */
export const DRIVES_WARNINGS = ['WARNING: [Synth 8-3330] design drives has an empty top module'];

/** The design's project in a new folder of into: every output the switch's level. { dir, project } */
export function drivesProject(into, device) {
  const dir = path.join(into, 'drives');
  fs.mkdirSync(dir, { recursive: true });
  const at = (port, pin, standard, drive) => `set_property -dict { PACKAGE_PIN ${pin} IOSTANDARD ${standard}${drive ? ` DRIVE ${drive}` : ''} } [get_ports {${port}}]`;
  fs.writeFileSync(path.join(dir, 'drives.vhd'), `library IEEE;
use IEEE.STD_LOGIC_1164.ALL;

entity drives is
  port ( sw : in  STD_LOGIC;
         q  : out STD_LOGIC_VECTOR (${DRIVE_OUTPUTS.length - 1} downto 0) );
end drives;

architecture rtl of drives is
begin
  q <= (others => sw);
end rtl;
`);
  fs.writeFileSync(path.join(dir, 'drives.xdc'), `${[at('sw', 'V17', 'LVCMOS33'), ...DRIVE_OUTPUTS.map(o => at(o.port, o.pin, o.standard, o.drive))].join('\n')}\n`);
  const project = { name: 'drives', top: 'drives', preferredLanguage: 'vhdl', board: 'basys3', device, constraints: 'drives.xdc', files: [{ path: 'drives.vhd', lang: 'vhdl', role: 'design' }] };
  return { dir, project };
}

/** The drive features of a pin's IOB in a .bit (none: []), by the bit database's index (bitIndexXc7's): pin => [feature]. */
export function driveReader(bit, index) {
  const { features } = framesToFeatures(readBitFramesXc7(bit, index).frames, index);
  return pin => {
    const [tile, site] = index.raw.pins[pin];
    return features.filter(f => f.tile === tile && !f.zero && f.key.startsWith(`${site}.`) && f.key.includes('.DRIVE.')).map(f => f.key.slice(site.length + 1));
  };
}

/** Each output's reading in a .bit: { lines: one an output (its pin, the drive asked, the feature found, and the one
 *  expected when it is another), different: the lines of those that differ }. */
export function readDrives(bit, index, outputs = DRIVE_OUTPUTS) {
  const found = driveReader(bit, index), lines = [], different = [];
  for (const o of outputs) {
    const got = found(o.pin), same = got.length === 1 && got[0] === o.feature;
    const line = `${o.pin} (${index.raw.pins[o.pin].join('.')}) ${o.standard} ${o.drive ? `${o.drive} mA` : 'with no DRIVE'}: ${got.join(' + ') || 'no drive feature'}${same ? '' : `, not ${o.feature}`}`;
    lines.push(line);
    if (!same) different.push(line);
  }
  return { lines, different };
}
