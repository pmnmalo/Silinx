// Night 1 of the Spartan-6 measurements (stage S6-0, #733): the work folder that ise-s6.sh implements.
// For each board (nexys3: XC6SLX16-3CSG324, atlys: XC6SLX45-3CSG324; mimas-v2: XC6SLX9-2CSG324, the XC6SLX9's phase 0,
// #7066; edge-spartan6: XC6SLX9-2TQG144, the EDGE Spartan 6's, #7364):
//   impl-<board>/<example>/   src/ (the example's HDL as the oracle's ISE build gives it to XST, server/ise.js), top.prj
//                             (XST's project), top.ucf (the board's pin assignment, as the New Project wizard writes it),
//                             top.txt (the top's name): ISE implements it from the HDL
//   edif-<board>/<example>/   top.edf, the open synthesis's netlist for the Spartan-6 (Yosys xc6s, from the same sources),
//                             top.ucf (the netlist's ports'):
//                             ISE implements Silinx's netlist (the packer's comparison, #721)
// and empty/<part>.xdl (an empty design of each part: the bitstream format, #724), manifest.json.
// Nothing here runs ISE; the folder stays outside the repository (ISE's outputs are never committed).
//
//   node research/s6/night1.mjs <work folder> [--only gates,blinky] [--boards nexys3] [--no-edif]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, elaborate } from '../../../../core/compile.js';
import { exampleProject, exampleUcf } from '../../../../scripts/example-project.mjs';
import { generateBuild, generatePrj } from '../../../../server/ise.js';
import { synthesisSources } from '../../../../core/translate-off.js';
import { EXAMPLE_ORDER } from '../../../../core/examples.js';
import { synthesizeOpen } from '../../../../core/synth-front.js';
import { yosysNode } from '../../src/synth-open-node.js';

/** The boards of night 1 and their parts as ISE names them. */
export const BOARDS = { nexys3: 'xc6slx16-csg324-3', atlys: 'xc6slx45-csg324-3', 'mimas-v2': 'xc6slx9-csg324-2', 'edge-spartan6': 'xc6slx9-tqg144-2' };

/** The UCF of the open synthesis's netlist (#7129): a one-bit vector port (btn(0 downto 0)) is a scalar in Yosys's EDIF,
 *  so its NET "btn<0>" is NET "btn" there (ngdbuild's ConstraintSystem:59 otherwise, which -aul does not cover on a
 *  PULLUP). ports: the netlist's, { name: bits }. */
export const netlistUcf = (ucf, ports) =>
  ucf.replace(/^(\s*NET\s+")([^"<]+)<0>"/gim, (all, net, name) => (ports[name] === 1 ? `${net}${name}"` : all));

/** The part as XDL names it: xc6slx16-csg324-3 -> xc6slx16csg324-3. */
export const xdlPart = part => part.replace(/-(?=[a-z])/, '');
/** The empty design of a part in XDL (no instance, no net). */
export const emptyXdl = part => `design "empty" ${xdlPart(part)} v3.2 ,\n  cfg "";\n`;

/** The open synthesis's EDIF of a design for the Spartan-6 (Yosys's write_edif from its JSON netlist). */
export async function openEdif(design, run = yosysNode) {
  const r = await synthesizeOpen(design, { family: 'spartan6', run });
  const top = r.top, json = r.files[`${top}.json`];
  const out = await run(['-q', '-p', `read_json ${top}.json; write_edif -pvector bra top.edf`], { [`${top}.json`]: json });
  const edf = out['top.edf'];
  const mod = JSON.parse(typeof json === 'string' ? json : new TextDecoder().decode(json)).modules[top];
  const ports = Object.fromEntries(Object.entries(mod.ports).map(([n, p]) => [n, p.bits.length]));
  return { edif: typeof edf === 'string' ? edf : new TextDecoder().decode(edf), cells: r.cells, ports };
}

/** Writes the work folder; returns the manifest. */
export async function writeNight1(work, { only = EXAMPLE_ORDER, boards = Object.keys(BOARDS), edif = true, run = yosysNode } = {}) {
  const manifest = { stage: 'S6-0', boards: {}, empty: [] };
  fs.mkdirSync(path.join(work, 'empty'), { recursive: true });
  const projects = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-night1-'));
  for (const board of boards) {
    const part = BOARDS[board];
    fs.writeFileSync(path.join(work, 'empty', `${part}.xdl`), emptyXdl(part));
    manifest.empty.push(part);
    manifest.boards[board] = { part, examples: {} };
    for (const name of only) {
      // (the example's project on the board, built as the oracle's ISE flow builds it, server/ise.js #7129: XST's copies of
      // the sources, a VHDL-2008 drawing's process(all) written out, every generated HDL file, a C module's, the .vhdl files)
      const { dir: pdir, project } = exampleProject(name, { board }, projects);
      const gen = await generateBuild(project, pdir, {});
      const dir = path.join(work, `impl-${board}`, name);
      fs.mkdirSync(dir, { recursive: true });
      fs.cpSync(path.join(gen.buildDir, 'src'), path.join(dir, 'src'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'top.prj'), generatePrj(gen.sources));
      const ucf = fs.readFileSync(path.join(gen.buildDir, `${project.top}.ucf`), 'utf8');
      fs.writeFileSync(path.join(dir, 'top.ucf'), ucf);
      fs.writeFileSync(path.join(dir, 'top.txt'), `${project.top}\n`);
      const entry = { top: project.top, unmatched: exampleUcf(name, { board }).unmatched.map(u => u.name ?? u) };
      if (edif) {
        const srcs = gen.sources.map(s => ({ path: s.buildPath, lang: s.lang, text: fs.readFileSync(path.join(gen.buildDir, s.buildPath), 'utf8') }));
        const e = await openEdif(elaborate(compile(synthesisSources(srcs)), project.top), run);
        const d2 = path.join(work, `edif-${board}`, name);
        fs.mkdirSync(d2, { recursive: true });
        fs.writeFileSync(path.join(d2, 'top.edf'), e.edif);
        fs.writeFileSync(path.join(d2, 'top.ucf'), netlistUcf(ucf, e.ports));
        fs.writeFileSync(path.join(d2, 'top.txt'), `${project.top}\n`);
        entry.openCells = e.cells;
      }
      manifest.boards[board].examples[name] = entry;
    }
  }
  fs.rmSync(projects, { recursive: true, force: true });
  fs.writeFileSync(path.join(work, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = k => { const i = args.indexOf(k); return i < 0 ? null : args.splice(i, 2)[1]; };
  const only = opt('--only')?.split(','), boards = opt('--boards')?.split(',');
  const noEdif = args.includes('--no-edif');
  const work = path.resolve(args.find(a => !a.startsWith('--')) || '');
  if (!args.length) { console.error('usage: node research/s6/night1.mjs <work folder> [--only a,b] [--boards nexys3,atlys,mimas-v2,edge-spartan6] [--no-edif]'); process.exit(2); }
  const m = await writeNight1(work, { ...(only && { only }), ...(boards && { boards }), edif: !noEdif });
  for (const [b, e] of Object.entries(m.boards)) console.log(`${b} (${e.part}): ${Object.keys(e.examples).length} examples${Object.entries(e.examples).filter(([, x]) => x.unmatched.length).map(([n, x]) => `; ${n} unmatched ${x.unmatched.join(' ')}`).join('')}`);
  console.log(`-> ${work}`);
}
