// The MCP server's related views (server/mcp.js, #2834): the read-only views the interface shows beside a document
// (its tabs' Show … Beside, web/js/related-views.js) that are no file of the project, made as the interface makes them,
// nothing written: an HDL source's translation to the other language (core/translate.js, #2711), a state diagram's ASM
// chart and an ASM chart's state diagram (core/fsm-asm.js), a Petri net's state machine (core/petri-fsm.js, #2696), a
// truth table's schematic (core/logic.js, #694), a state diagram's (its gate-level implementation, core/fsm-schematic.js,
// #4910) and a truth table's results, the editor's results panel (#2927); a register map's header or Python module (core/regmap-header.js,
// #5288), what its editor's Header button writes, written by write_file; a Petri net's Analysis (core/petri-analysis.js, #8613);
// a module's C model, View C Model (core/c-model.js, #8644). The others are read_file's (a drawing's HDL), c_generated's and
// c_synthesis_report's (a C source's).
import * as P from './projects.js';
import { toolError, readProject, STR, PROJECT, projectText, noGatesRefusal, benchIds } from './mcp-util.js';
import { hdlLangOf } from '../core/file-kinds.js';
import { notationSetting } from './mcp-notation.js';
import { NOTATION_IDS, showExpr } from '../core/expr-notation.js';
import { MAX_NODES, litsOf, part, sizeOf } from '../core/expr-part.js';
import { TABLE_RE } from '../core/drawing-kinds.js';

const VIEWS = ['translation', 'asm', 'fsm', 'schematic', 'results', 'header', 'analysis', 'c'];
// (Settings ▸ Boolean Notation's, #3915, then the older ones formatExpr has)
const NOTATIONS = [...NOTATION_IDS, 'slash-compact', 'textbook', 'compact', 'ascii'];
const base = p => p.split('/').pop();

async function source(name, rel) {
  return projectText(name, rel, `no file '${rel}' in the project '${name}'`);
}
const json = (text, rel) => { try { return JSON.parse(text); } catch (e) { throw toolError(`${rel}: ${e.message}`); } };

export const VIEW_TOOLS = [
  {
    name: 'related_view', title: 'A read-only view related to a source',
    description: 'A read-only view beside a source: translation (an HDL source in its other language), asm (a state diagram\'s ASM chart, JSON), fsm (an ASM chart\'s state diagram, a Petri net\'s state machine; JSON), schematic (a truth table\'s or circuit\'s logic drawn, a state diagram\'s in gates and D flip-flops; JSON), results (a truth table\'s per output, as its editor: least-gates, least-delay, Karnaugh, Quine-McCluskey\'s, canonical, XOR, NAND, NOR forms, minterms, maxterms, gates; the logic set_output_logic sets), header (a register map\'s .h or .py, written as by its Header button), analysis (a Petri net\'s Analysis: markings, bounds, deadlocks, liveness, invariants), c (a module\'s C model, View C Model).',
    inputSchema: { type: 'object', properties: { project: PROJECT, path: STR('A .vhd, .v or a drawing (.fsm.json, .asm.json, .pn.json, .bool.json, .circ.json, .regs.json).'), view: { type: 'string', enum: VIEWS, description: 'The view.' }, notation: { type: 'string', enum: NOTATIONS, description: 'results, fsm: the expressions\' notation (default: the table\'s own, else set_notation\'s Boolean Notation, else engineering, a̅.b + c).' }, module: STR('c: a module of the file (default: its only one, or the one named as the file).') }, required: ['project', 'path', 'view'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },   // (header writes the map's .h or .py, as its Header button, #8948, #10769)
    // (every view holds the source's names, a translation its text: labelled, #4174)
    async run(args) { return { ...await relatedView(args), untrusted: `the view of ${args.path}, which holds its names and text` }; },
  },
];

async function relatedView({ project: name, path: rel, view, notation, module: mod }) {
  await readProject(name);
  if (!VIEWS.includes(view)) throw toolError(`view: ${VIEWS.join(', ')}`);
  const text = await source(name, rel);
  if (view === 'translation') {
    const { translateSource, translatedPath, translationLang } = await import('../core/translate.js');
    const from = hdlLangOf(rel);
    if (!from) throw toolError(`${rel}: an HDL source (.vhd, .v) is translated`);
    const to = translationLang(rel, from === 'vhdl' ? 'verilog' : 'vhdl');
    const sources = (await P.readSources(name)).filter(s => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog'));
    const r = translateSource(text, { path: rel, to, sources });
    if (!r.ok) throw toolError(`${base(rel)} cannot be translated to ${to === 'vhdl' ? 'VHDL' : 'Verilog'}: ${r.errors.map(e => `${e.line ? `line ${e.line}: ` : ''}${e.message}`).join('; ')}`);
    return { text: r.text, data: { project: name, path: rel, view, lang: to, name: translatedPath(base(rel), to), text: r.text } };
  }
  if (view === 'c') return cModelView(name, rel, text, mod);
  if (view === 'header') {
    const R = await import('../core/regmap.js');
    if (!R.isRegmapFile(rel)) throw toolError(`${rel}: a register map (.regs.json) has a header`);
    const read = R.readRegmap(text);
    if (read.error) throw toolError(`${rel}: ${read.error}`);
    // (written where the editor's Header button writes it, with its messages: core/regmap-header.js, #8948)
    const [{ regmapHeaderToWrite }, { benchFileOf }, { benchTexts }] = await Promise.all([import('../core/regmap-header.js'),
      import('../core/bench-doc.js'), import('./bench-texts.js')]);
    const files = await P.fileTree(name);
    const h = await regmapHeaderToWrite(read.regmap, rel, await P.readProject(name), { files, texts: await benchTexts(name, files, benchFileOf(files)) });
    if (h.error) throw toolError(h.error);
    try { await P.writeFile(name, h.file, h.code); } catch (e) { throw toolError(e.message); }
    return { text: `${h.message}\n${h.code}`, data: { project: name, path: rel, view, name: h.file.split('/').pop(), file: h.file, text: h.code } };
  }
  if (view === 'analysis') {
    if (!/\.pn\.json$/i.test(rel)) throw toolError(`${rel}: a Petri net (.pn.json) has an Analysis`);
    return petriAnalysis(name, rel, json(text, rel));
  }
  if (view === 'results') {
    if (!TABLE_RE.test(rel)) throw toolError(`${rel}: a truth table (.bool.json, .tt.json) has results`);
    if (notation === undefined) notation = json(text, rel).notation || await notationSetting();   // (the table's own, #3939, else the one set)
    if (!NOTATIONS.includes(notation)) throw toolError(`notation: ${NOTATIONS.join(', ')}`);
    return tableResults(name, rel, json(text, rel), notation);
  }
  if (view === 'schematic') {
    // (a drawing's gate-level schematic: its device's view, an FPGA's or a design project's; not a microcontroller's nor a
    // node's that is no device, as the Design pane's badges, #6157)
    const refused = await noGatesRefusal(name, rel);
    if (refused) throw toolError(refused);
    // (a circuit's, #4069: its HDL in its logic form drawn)
    if (/\.circ\.json$/i.test(rel)) {
      await (await import('../core/circuit-kicad.js')).useProjectParts(P, name);   // (the project's KiCad parts, #4280)
      const r = await (await import('../core/circuit-sch.js')).circuitSchematic(json(text, rel));
      if (r.errors) throw toolError(`the schematic of ${base(rel)}: ${r.errors.join('; ')}`);
      return reply(name, rel, view, r.doc);
    }
    // (a state diagram's, #4910: its gate-level implementation)
    if (/\.fsm\.json$/i.test(rel)) {
      const r = (await import('../core/fsm-schematic.js')).fsmSchematic(json(text, rel));
      if (r.error) throw toolError(`${base(rel)}: ${r.error}`);
      return reply(name, rel, view, r.doc);
    }
    if (!TABLE_RE.test(rel)) throw toolError(`${rel}: a truth table (.bool.json, .tt.json), a circuit (.circ.json) or a state diagram (.fsm.json) has a schematic`);
    const { schematicFromTable, validateTable, normalizeTable } = await import('../core/logic.js');
    const m = normalizeTable(json(text, rel));
    const errs = validateTable(m).filter(x => x.severity !== 'warning');
    if (errs.length) throw toolError(`the schematic of ${base(rel)}: ${errs.map(x => x.message).join('; ')}`);
    return reply(name, rel, view, schematicFromTable(m));
  }
  if (view === 'asm') {
    if (!/\.fsm\.json$/i.test(rel)) throw toolError(`${rel}: a state diagram (.fsm.json) has an ASM chart`);
    const F = await import('../core/fsm.js');
    const f = F.normalizeFsm(json(text, rel));
    const errs = F.fsmErrors(f);
    if (errs.length) throw toolError(`the ASM chart of ${base(rel)}: ${errs.map(x => x.message).join('; ')}`);
    return reply(name, rel, view, F.fsmToAsm(f));
  }
  if (/\.pn\.json$/i.test(rel)) {
    const { petriToFsm } = await import('../core/petri-fsm.js');
    const r = petriToFsm(json(text, rel), { notation: notation ?? await notationSetting() });   // (#3915)
    if (!r.fsm) throw toolError(`the state machine of ${base(rel)}: ${r.error}`);
    return reply(name, rel, view, r.fsm, { states: r.states, truncated: !!r.truncated });
  }
  if (!/\.asm\.json$/i.test(rel)) throw toolError(`${rel}: an ASM chart (.asm.json) or a Petri net (.pn.json) has a state diagram`);
  const { asmToFsm } = await import('../core/fsm.js');
  try { return reply(name, rel, view, asmToFsm(json(text, rel), { notation: notation ?? await notationSetting() })); } catch (e) { if (e.toolError) throw e; throw toolError(`${base(rel)} cannot be shown as a state diagram: ${e.message}`); }
}

// a Petri net's Analysis (#8613), as its editor's ⋮ ▸ ∑ Analysis panel says it: core/petri-analysis.js, its words
// core/petri-analysis-text.js
async function petriAnalysis(name, rel, doc) {
  const { normalizePetri } = await import('../core/petri.js');
  const { analyzePetri } = await import('../core/petri-analysis.js');
  const { analysisText } = await import('../core/petri-analysis-text.js');
  const m = normalizePetri(doc), a = analyzePetri(m), t = analysisText(m, a);
  const list = (l) => (l == null ? ['  too many to compute'] : l.length ? l.map(x => `  ${x}`) : ['  none']);
  const lines = [t.summary, ...t.props.map(p => `${p.name}: ${p.text}`),
    'Places:', ...t.places.map(p => `  ${p.name}: most tokens ${p.most}, capacity ${p.capacity}, ${p.bits}`),
    'Transitions:', ...t.transitions.map(x => `  ${x.name}: ${x.text}`),
    ...(t.deadlocks.length ? ['Deadlocks:', ...t.deadlocks.map(d => `  ${d.text} after ${d.after}`)] : []),
    'P-invariants (weighted token sums that never change):', ...list(t.pInvariants),
    'T-invariants (firing counts that bring a marking back):', ...list(t.tInvariants),
    `${t.graph.title}:`, ...t.graph.lines.map((l, i) => `  M${i}: ${l}`)];
  return { text: lines.join('\n'), data: { project: name, path: rel, view: 'analysis', ...t, states: a.states.length, truncated: a.truncated, deadlockCount: a.deadlockCount,
    bounds: a.bounds, liveness: a.liveness, safe: a.safe, live: a.live, reversible: a.reversible, conservative: a.conservative } };
}

// View C Model (#1530, #8644): the C model of the module of an HDL source or of a drawing's HDL file (the module given, or
// the file's only one, or the one named as the file), as the Processes' View C Model writes it (core/c-model.js)
async function cModelView(name, rel, text, mod) {
  let file = rel;
  if (!hdlLangOf(rel)) {
    const m = /\.(fsm|asm|tt|bool|pn|sch)\.json$/i.test(rel) ? json(text, rel) : null;
    if (!m) throw toolError(`${rel}: an HDL source (.vhd, .v) or a drawing has a C model`);
    if (!m.generatedFile) throw toolError(`${rel} has no HDL file: its C model is its device's`);
    file = m.generatedFile;
  }
  // (its own device's modules before others of their names, #11281)
  const [ids, { nodeOfPath }, { placeSources }] = await Promise.all([benchIds(name, await P.readProject(name)), import('../core/bench-layout.js'), import('../core/device-sources.js')]);
  const all = (await P.readSources(name)).filter(s => !s.missing), at = nodeOfPath(file, ids);
  const sources = at == null ? all : placeSources(all, at, ids);
  const { compile } = await import('../core/compile.js');
  let mods = [];
  try { mods = [...compile(sources.filter(s => (s.lang === 'vhdl' || s.lang === 'verilog') && s.role !== 'sim')).modules.values()].filter(m => m.file === file).map(m => m.name); } catch { /* its errors: cModelOf's */ }
  const stem = base(file).replace(/\..*$/, '').toLowerCase();
  const top = mod ?? (mods.length === 1 ? mods[0] : mods.find(m => m.toLowerCase() === stem));
  if (mod != null && !mods.some(m => m.toLowerCase() === mod.toLowerCase())) throw toolError(`no module '${mod}' in ${file}${mods.length ? `: ${mods.join(', ')}` : ''}`);
  if (!top) throw toolError(mods.length ? `${file} holds ${mods.join(', ')}: give module` : `no module in ${file}`);
  const r = await (await import('../core/c-model.js')).cModelOf(sources, top);
  if (!r.ok) throw toolError(r.error);
  return { text: `${r.message}\n\n${r.text}`, data: { project: name, path: rel, view: 'c', module: top, name: r.name, clock: r.clock, text: r.text } };
}
const reply = (name, rel, view, model, more = {}) => ({ text: JSON.stringify(model, null, 2), data: { project: name, path: rel, view, model, ...more } });

// a truth table's results, as the editor's results panel shows them (web/js/truthtable.js renderResults, #2927): each
// output's HDL logic too (#2951), and the minimal solution its SOP and POS use (#2950)
async function tableResults(name, rel, doc, notation) {
  const L = await import('../core/logic.js');
  const { canonicalCost } = await import('../core/logic-canon.js');
  const m = L.normalizeTable(doc);
  const errs = L.validateTable(m).filter(x => x.severity !== 'warning');
  if (errs.length) throw toolError(`the results of ${base(rel)}: ${errs.map(x => x.message).join('; ')}`);
  const { cubeText } = await import('../core/qm.js');
  const n = m.inputs.length, kmap = n <= L.MAX_KMAP_INPUTS;
  const outputs = m.outputs.map(o => {
    const A = L.analyzeOutput(m, o);   // (past 6 inputs, Quine-McCluskey's: bounded, #3939)
    // (a large table's expression shown in part, as the editor's: its first operators and literals, then its number of
    // literals, #4150; in full it was hundreds of megabytes at 16 inputs, the NAND form's the most)
    const ex = ast => {
      const cut = sizeOf(ast) > MAX_NODES;
      return `${o} = ${showExpr(cut ? part(ast, { n: MAX_NODES }) : ast, notation)}${cut ? ` (shown in part: ${litsOf(ast)} literal(s) in all)` : ''}`;
    };
    // a minimal form (the solution used, `used`) and every minimal solution of it (#2928, #2950); `many`: the cap reached
    // (a form's terms, literals and gates by type, as the editor says them, #4091)
    const cost = (ast, form) => { const c = L.formCost(ast, form); return { cost: c.text, gates: c.gates.types.map(([type, k]) => ({ type, count: k })) }; };
    const minimal = r => ({ expr: ex(r.ast), terms: r.terms.length, literals: r.literals, ...cost(r.ast, r.form), used: r.pick, many: r.solutions >= 64,
      solutions: r.alternatives.map(a => ({ expr: ex(a.ast), terms: a.terms.length, literals: a.literals, gates: a.gates })) });
    // Quine-McCluskey's (#3939): its prime implicants, the essential ones, the columns of its steps when small, minimal or not proven
    const cube = (c, pos) => ex(L.minimalAst({ form: pos ? 'pos' : 'sop', terms: [c] }, m.inputs)).replace(/^[^=]*= /, '');
    const qm = r => ({ expr: ex(r.ast), terms: r.terms.length, literals: r.literals, ...cost(r.ast, r.form), exact: r.exact, method: r.method,
      primes: r.primes.map(p => ({ cube: cubeText(p, n), expr: cube(p, r.form === 'pos'), essential: p.essential })),
      essential: r.essential.map(p => cube(p, r.form === 'pos')),
      columns: r.steps?.columns ? r.steps.columns.map(col => col.map(c => ({ cube: cubeText(c, n), combined: c.combined }))) : null });
    const formName = f => L.formName(m, f);   // (the minimal SOP and POS past 6 inputs: Quine-McCluskey's, as the editor's)
    const least = goal => { const r = L.outputForm(m, o, goal); return { form: formName(r.form), expr: ex(r.ast), ...cost(r.ast, r.form) }; };
    const hdl = L.outputForm(m, o);
    return {
      output: o, canonicalSop: ex(A.canon.sop), canonicalPos: ex(A.canon.pos), minterms: `${o} = ${A.sigma}`, maxterms: `${o} = ${A.pi}`,
      canonicalCost: canonicalCost(A.col, m.inputs.length),   // (their terms, literals and gates, #3072)
      canonicalSopCost: cost(A.canon.sop, 'csop'), canonicalPosCost: cost(A.canon.pos, 'cpos'),
      kmap: kmap ? { sop: minimal(A.sop), pos: minimal(A.pos) } : null, quineMcCluskey: { sop: qm(A.qm.sop), pos: qm(A.qm.pos) },
      xor: A.xor ? ex(A.xor.ast) : null, nand: ex(A.nand.ast), nor: ex(A.nor.ast),
      xorCost: A.xor ? cost(A.xor.ast, 'xor') : null, nandCost: cost(A.nand.ast, 'nand'), norCost: cost(A.nor.ast, 'nor'), leastGates: least('gates'), leastDelay: least('delay'),
      hdlLogic: { form: L.formOf(m, o), name: formName(L.formOf(m, o)), expr: ex(hdl.ast), what: hdl.what },
    };
  });
  const lines = outputs.flatMap(r => [   // (the editor's order, #3065)
    // (the function, then its terms, literals and gates by type, #4091)
    `Least gates: ${r.leastGates.expr}   (${r.leastGates.cost})`, `Least delay: ${r.leastDelay.expr}   (${r.leastDelay.cost})`,
    // (then the Karnaugh map's, up to 6 inputs, and Quine-McCluskey's, #3939)
    ...(r.kmap ? ['sop', 'pos'].flatMap(k => [`Karnaugh map ${k.toUpperCase()}: ${r.kmap[k].expr}   (${r.kmap[k].cost})`, ...solutionLines(r.kmap[k])])
      : [`Karnaugh map: none for more than ${L.MAX_KMAP_INPUTS} inputs (it has ${n}): the simplified function is Quine-McCluskey's.`]),
    ...['sop', 'pos'].flatMap(k => qmLines(k, r.quineMcCluskey[k])),
    // (its list, #2952, then its expression, #3069, its terms and literals, #3072)
    `Canonical SOP: ${r.minterms}   (${r.canonicalSopCost.cost})`, `  ${r.canonicalSop}`,
    `Canonical POS: ${r.maxterms}   (${r.canonicalPosCost.cost})`, `  ${r.canonicalPos}`,
    ...(r.xor ? [`XOR form: ${r.xor}   (${r.xorCost.cost})`] : []), `NAND form: ${r.nand}   (${r.nandCost.cost})`, `NOR form: ${r.nor}   (${r.norCost.cost})`,
    `HDL logic: ${r.hdlLogic.name}: ${r.hdlLogic.expr}   (${r.hdlLogic.what})`, '']);
  return { text: lines.join('\n').trimEnd(), data: { project: name, path: rel, view: 'results', notation, inputs: m.inputs, outputs } };
}
// Quine-McCluskey's SOP or POS (#3939): its expression, its prime implicants (up to 40 listed) and the essential ones
const qmLines = (k, q) => [`Quine-McCluskey ${k.toUpperCase()}: ${q.expr}   (${q.cost}${q.exact ? '' : '; not proven minimal'})`,
  q.primes.length <= 40 ? `  Prime implicants${k === 'pos' ? ' of the 0s' : ''}: ${q.primes.map(p => `${p.cube} ${p.expr}`).join(', ') || 'none'}` : `  ${q.primes.length} prime implicant(s)`,
  `  Essential: ${q.essential.join(', ') || 'none'}`];
// the minimal solutions of a form, when it has several (#2928), as the editor's selector says them, the one used marked
const solutionLines = m => (m.solutions.length < 2 ? [] : [
  `  ${m.many ? 'Many minimal solutions exist; the first 64 can be browsed.' : `${m.solutions.length} minimal solutions exist.`}`,
  ...m.solutions.map((x, i) => `  Solution ${i + 1} of ${m.solutions.length}: ${x.expr}${i === m.used ? '   (used)' : ''}`)]);
