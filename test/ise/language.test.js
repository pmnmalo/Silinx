// What XST makes of VHDL the standard and Silinx could read differently (opt-in, as test/ise/examples.test.js: it needs
// ISE's Docker image): XST, the reference for language questions, synthesizes a small design and netgen writes its netlist
// (postsynth), simulated here for every input beside Silinx's own reading of the same source.
//
//   SILINX_ISE_TESTS=1 SILINX_ISE_HOST=user@host node --test test/ise/language.test.js
//   SILINX_ISE_HOST=local: the image on this machine (the self-hosted runner, .github/workflows/ise.yml)
//   SILINX_ISE_REMOTE_DIR: the host's folder for the work, one its Docker shares (#482); default ~/.silinx/config.json's
//   ssh.remoteDir, else the home
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compile, elaborate } from '../../core/compile.js';
import { primitiveSources } from '../../core/unisim.js';
import { scalarizeNetlist } from '../../core/netlist-hier.js';
import { Simulator } from '../../core/simulator.js';
import { resolveBoard } from '../../server/devices.js';
import { iseExamplesConfig } from '../ise-examples-config.mjs';

const IMAGE = process.env.SILINX_ISE_IMAGE || 'xilinx/ise:14.7';
const enabled = process.env.SILINX_ISE_TESTS === '1';
// the host only from the environment (never written in a file)
const LOCAL = process.env.SILINX_ISE_HOST === 'local';
const HOST = LOCAL ? null : /^(?:([\w.-]+)@)?([\w.:-]+)$/.exec(process.env.SILINX_ISE_HOST || '');
const skip = !enabled ? 'set SILINX_ISE_TESTS=1 to run the ISE tests' : !HOST && !LOCAL ? 'set SILINX_ISE_HOST=user@host (the machine with the ISE Docker image), or local (the image here)' : false;

let tmp;
before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-language-'));
  if (skip) return;
  // the user's remoteDir, read before the test's own configuration replaces theirs (#1916)
  const config = iseExamplesConfig({ host: LOCAL ? null : { user: HOST[1], host: HOST[2] }, image: IMAGE, folder: 'silinx-language' });
  process.env.SILINX_CONFIG_DIR = path.join(tmp, 'cfg');
  fs.mkdirSync(process.env.SILINX_CONFIG_DIR, { recursive: true });
  fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), JSON.stringify(config));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// #9727: a qualified aggregate's named choices (q); given to a vector, the same take its range (d, the control)
const AGG_ORDER = `library ieee;
use ieee.std_logic_1164.all;

entity agg_order is
  port (a, b : in  std_logic;
        q    : out std_logic_vector(1 downto 0);
        d    : out std_logic_vector(1 downto 0));
end agg_order;

architecture rtl of agg_order is
begin
  q <= std_logic_vector'(1 => a, 0 => b);
  d <= (1 => a, 0 => b);
end rtl;
`;
// by the standard (IEEE 1076, array aggregates): q's least choice on the left, q(1) = b and q(0) = a; d(1) = a, d(0) = b
const AGG_VALUES = ['a0 b0: q00 d00', 'a0 b1: q10 d01', 'a1 b0: q01 d10', 'a1 b1: q11 d11'];

const NO_LOC = 'WARNING: 6 port bit(s) have no LOC constraint (a, b, q<0>, q<1>, d<0>, d<1>): Silinx assigns free I/O pins automatically - do NOT program real hardware with this bitstream';

const TB = `library ieee;
use ieee.std_logic_1164.all;
entity tb is end tb;
architecture sim of tb is
  signal a, b : std_logic := '0';
  signal q, d : std_logic_vector(1 downto 0);
begin
  dut : entity work.agg_order port map (a => a, b => b, q => q, d => d);
  process begin
    for i in 0 to 3 loop
      if i >= 2 then a <= '1'; else a <= '0'; end if;
      if i mod 2 = 1 then b <= '1'; else b <= '0'; end if;
      wait for 200 ns;
      report "a" & std_logic'image(a) & " b" & std_logic'image(b) & ": q" & std_logic'image(q(1)) & std_logic'image(q(0)) & " d" & std_logic'image(d(1)) & std_logic'image(d(0));
    end loop;
    wait;
  end process;
end sim;
`;
/** What the test bench reports of a design's text, no error nor warning. */
function reported(file, text) {
  const all = [{ path: 'tb.vhd', lang: 'vhdl', text: TB }, { path: file, lang: 'vhdl', text }];
  const lib = compile([...primitiveSources(all), ...all]), d = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...d.diags].filter((x) => !/redefined/.test(x.message)).map((x) => `${x.severity} ${x.file}:${x.line} ${x.message}`), []);
  const s = new Simulator(d);
  s.run(2e9);
  return s.log.map((e) => e.text.replaceAll("'", ''));
}

test('#9727 Silinx: a qualified aggregate\'s named choices from the least, one given to a vector in its range', () => {
  assert.deepEqual(reported('agg_order.vhd', AGG_ORDER), AGG_VALUES);
});

test('#9727 XST: its netlist gives the same bits', { skip, timeout: 30 * 60000 }, async () => {
  const { createJob } = await import('../../server/jobs.js');
  const { runImplementation } = await import('../../server/ise.js');
  // (no board: synthesized only, its ports on no pin, of which Silinx warns)
  const dir = path.join(tmp, 'agg_order');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'agg_order.vhd'), AGG_ORDER);
  const project = { name: 'agg_order', top: 'agg_order', device: resolveBoard('basys2', { variant: '250' }).device, files: [{ path: 'agg_order.vhd', lang: 'vhdl', role: 'design' }] };
  const job = createJob('language', (j) => runImplementation(j, { project, projectDir: dir, steps: ['synth', 'postsynth'] }));
  while (job.status === 'running') await new Promise((r) => setTimeout(r, 1000));
  assert.equal(job.status, 'ok', job.lines.filter((l) => /ERROR/.test(l)).join('\n'));
  assert.deepEqual(job.lines.filter((l) => /^WARNING/.test(l)), [NO_LOC]);
  const model = fs.readFileSync(path.join(dir, job.result.reports.simModels.postsynth.path), 'utf8');
  assert.deepEqual(reported('agg_order_synthesis.vhd', scalarizeNetlist(model)), AGG_VALUES);
});
