// A design that shows a die's clock rows right (#10099), to be implemented by ISE from HDL (ise-impl.sh, impl-remote.sh)
// and written again by Silinx's bitgen (check-writer.mjs): a counter (blinky) and a chain of flip-flops, one beside every
// horizontal clock row (GCLKH), in the CLB above and the one below it, in the first and the last CLB column, all on one
// global clock. A clock row whose bit is wrong differs from ISE's bitstream.
//   PART=xc3s1200efg320-4 node gen-clockrows.mjs graph outdir      (graph: a part, a description, a device report)
import fs from 'node:fs';
import { loadGraph } from './xdlrc-graph.mjs';

const [graph, out] = process.argv.slice(2);
const clbs = new Map(), rows = new Set();
for (const t of loadGraph(graph).tiles) {
  const m = /^(CLB|GCLKH)_X(\d+)Y(\d+)$/.exec(t.name);
  if (m?.[1] === 'GCLKH') rows.add(+m[3]);
  else if (m) clbs.set(`${m[2]},${m[3]}`, t.sites.find(s => s.type === 'SLICEL').name);
}
const ys = [...new Set([...rows].flatMap(y => [y, y + 1]))].sort((a, b) => a - b);
// (the chain up the first column, then down the last: only one net crosses the die's long-line splitters sideways)
const left = [], right = [];
for (const y of ys) {
  const xs = [...clbs.keys()].map(k => k.split(',').map(Number)).filter(([, cy]) => cy === y).map(([x]) => x);
  if (xs.length) { left.push(clbs.get(`${Math.min(...xs)},${y}`)); right.unshift(clbs.get(`${Math.max(...xs)},${y}`)); }
}
const at = [...left, ...right];
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(`${out}/top.v`, `// #10099 (gen-clockrows.mjs): a counter, and a flip-flop beside every clock row of the die
module top (input clk, output led, output q);
  reg [23:0] n = 0;
  always @(posedge clk) n <= n + 1;
  assign led = n[23];
  (* shreg_extract = "no" *) reg ${at.map((_, i) => `ff${i} = 0`).join(', ')};   // (each its own flip-flop, no SRL16)
  assign q = ff${at.length - 1};
  always @(posedge clk) begin
${at.map((_, i) => `    ff${i} <= ${i ? `ff${i - 1}` : 'n[0]'};`).join('\n')}
  end
endmodule
`);
fs.writeFileSync(`${out}/top.ucf`, `NET "clk" LOC = "B8" ;\n${at.map((site, i) => `INST "ff${i}" LOC = "${site}" ;\n`).join('')}`);
console.log(`${at.length} flip-flops beside ${rows.size} clock rows`);
