// A simulated FPGA board of the test rig (#1830, scripts/rig/simulated.mjs), as adepttool's Python is run on a real one: the
// logic analyzer's scans (scripts/ila-scan.py's lines). The board
// keeps the sources and the capture settings of the project the bitstream was built in, and answers the scans by their
// simulation with the logic analyzer's own core in it: it checks the rig and the core, not the bitstream.
import path from 'node:path';
import readline from 'node:readline';
import { CAPTURE_TOP } from '../../core/ila-insert.js';

/** What a board programmed with `bitfile` keeps: its project's design and capture settings. */
export async function designOf(bitfile) {
  const P = await import('../../server/projects.js');
  const { viewSourcesOf } = await import('../../server/mcp-util.js');
  const name = path.relative(P.projectDir('x').replace(/x$/, ''), bitfile).split(path.sep)[0], pj = await P.readProject(name);
  return { top: pj.top, capture: pj.capture ?? null, sources: (await viewSourcesOf(name, pj, false)).map(({ path: p, lang, text }) => ({ path: p, lang, text })) };
}

// the scans of every request so far simulated: their words. 1.1 ms of the board's time go by before the first poll (the
// request after the arming's), more than any capture's period (scripts/rig/capture.mjs), and 1 us before the others
async function words(d, requests, bits) {
  const { compile, elaborate, simulate } = await import('../../core/compile.js');
  const { captureSources } = await import('../../core/ila-insert.js');
  const { idleTop } = await import('./capture.mjs');
  const design = elaborate(compile(d.sources), d.top), c = captureSources(design, d.capture, { link: 'ports' });
  const cmds = requests.flatMap((r, at) => r.map((w, i) => ({ cmd: Number(BigInt(`0x${w}`) & 3n), wait: i ? 0 : at === 1 ? 1100000 : 1000 })));
  const bench = `\`timescale 1ns / 1ps
module silinx_rig_board;
  reg clk = 0, tck = 0, sel = 0, capture = 0, shift = 0, tdi = 0;
  wire tdo;
  reg [${bits - 1}:0] got;
  integer i;
  always #10 clk = ~clk;
  ${idleTop(design, CAPTURE_TOP, d.capture.clock, '.tck(tck), .sel(sel), .capture(capture), .shift(shift), .tdi(tdi), .tdo(tdo)')}
  task scan(input [1:0] cmd);
    begin
      sel = 1; capture = 1; #20 tck = 1; #20 tck = 0; capture = 0; shift = 1;
      for (i = 0; i < ${bits}; i = i + 1) begin
        tdi = i < 2 ? cmd[i] : 1'b0;
        #20 got[i] = tdo;
        tck = 1; #20 tck = 0;
      end
      shift = 0; sel = 0;
      #20 tck = 1; #20 tck = 0; #20 tck = 1; #20 tck = 0;
      $display("S %b", got);
    end
  endtask
  initial begin
${cmds.map((x) => `    ${x.wait ? `#${x.wait} ` : ''}scan(2'd${x.cmd});`).join('\n')}
    $finish;
  end
endmodule
`;
  const r = simulate([...d.sources, ...c.sources, { path: 'rig/board.v', lang: 'verilog', text: bench }], 'silinx_rig_board');
  if (r.errors.length) throw new Error(r.errors.map((e) => `${e.file}:${e.line} ${e.message}`).join('; '));
  return r.sim.log.filter((l) => /^S [01]+$/.test(l.text)).map((l) => BigInt(`0b${l.text.slice(2)}`));
}

/** scripts/ila-scan.py's requests answered for the board `b` (its fault: 'silent' never triggers, 'wrong' reads a bit wrong). */
export async function scans(b, bits) {
  const say = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
  if (!b?.design?.capture) return say({ error: b ? 'the simulated board holds no design with a logic analyzer' : 'no Digilent Adept board found: is it connected and powered on?' });
  say({ ready: true, product: `simulated ${b.board}`, fpga: 'xc3s' });
  const asked = [];
  for await (const line of readline.createInterface({ input: process.stdin })) {
    const m = JSON.parse(line);
    if (m.close) break;
    asked.push(m.scan);
    const all = await words(b.design, asked, bits), from = all.length - m.scan.length;
    // (a scan reads the word of the scan before it, core/ila-capture.js: a sample's after a read, else the status)
    const before = asked.flat().map((w) => Number(BigInt(`0x${w}`) & 3n));
    say({ words: all.slice(from).map((w, i) => {
      const read = before[from + i - 1] === 2;
      return (read ? (b.fault === 'wrong' ? w ^ 1n : w) : b.fault === 'silent' ? w & ~6n : w).toString(16);
    }) });
  }
}
