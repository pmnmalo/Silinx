// Usability (#9253, area E): a guided lab and a graded exercise, as a student goes through them. gates-fpga's First steps:
// its first three steps done by the example as it is; its fourth not done, its hint then; its output drawn in the
// schematic from the wrong net, then from the right one; its pin typed in the constraints: every step done. The counter4
// exercise: its visible tests on a design that does not read its enable (10 of 40 points, the cycle that differs shown),
// the design corrected by typing, all its tests: 100 of 100. After every step the project's state, the Errors and
// Warnings tabs and the console's lines exactly. In Portuguese too (SILINX_USABILITY_LANG=pt).
import { before, after } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from '../ui/harness.js';
import { LABS } from '../../core/labs-shipped.js';
import { RUN } from './lib/session.js';
import { BenchSession } from './lib/bench-project.js';
import { flowActions } from './lib/flow-actions.js';
import { schActions } from './lib/sch-actions.js';
import { tr } from './lib/hdl-actions.js';
import { same } from './lib/project-session.js';

const FILE = 'test/usability/labs.test.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const LAB = '.doc:not([hidden]) .lab', EX = '.doc:not([hidden]) .ex';

async function openLab(page, id) {
  const [projL, itemL, dlgL] = await tr(page, ['Project', 'Guided Labs…', 'Guided Labs']);
  await page.menu(projL, itemL);
  await page.waitDialog(dlgL);
  await page.click(`.dlg-overlay .lab-pick[data-lab="${id}"]`);
  await page.waitNoDialog();
  await page.waitFor((d, i) => window.Silinx.active?.id === `lab:${i}` && document.querySelector(d)?.dataset.ready === '1', [LAB, id], { what: 'the lab' });
}
/** Check Step, to the lab shown again with its answer in the console. */
async function checkStep(page) {
  const n = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
  const [btnL] = await tr(page, ['Check Step']);
  await page.click(`${LAB} .lab-bar .asm-btn`, { text: btnL });
  await page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).some((l) => /^(Step done\.|Not done yet|Passo feito|Ainda n)/.test(l.textContent)), [n], { what: 'the step checked', timeout: 60000 });
  await page.waitFor((d) => !document.querySelector(`${d} .lab-bar [data-cmd="check-step"]`).disabled, [LAB], { what: 'the lab shown again' });
}
const labNow = (page) => page.eval((d) => ({ num: document.querySelector(`${d} .lab-num`).textContent, title: document.querySelector(`${d} .lab-title`).textContent, hint: document.querySelector(`${d} .lab-hint`)?.textContent ?? null, steps: [...document.querySelectorAll(`${d} .lab-step`)].map((x) => (x.classList.contains('done') ? '✓' : '·')).join('') }), LAB);
const exNow = (page) => page.eval((d) => ({ status: [...document.querySelectorAll(`${d} .doc-status .ds-f`)].map((x) => x.textContent), tests: [...document.querySelectorAll(`${d} .ex-tests tr`)].slice(1).map((r) => [...r.children].map((c) => c.textContent).join(' | ')) }), EX);

const W = (x) => `WARNING:Silinx - ${x}`;

uiTest('usability: a guided lab: gates-fpga\'s First steps, its output drawn from a wrong net and from the right one', E, async (page) => {
  await page.setViewport(1440, 900);
  await makeProject(env, { name: 'UsabLab', template: 'gates-fpga' });
  const s = new BenchSession(page, env, { file: FILE, title: 'a guided lab' });
  await s.start();
  const sch = schActions(page), SCH = 'basys2/src/gates.sch.json', UCF = 'basys2/constraints/gates.ucf', TITLES = ['The project', 'Check Syntax', 'Simulate', 'Add an output', 'A pin of the board'];
  const HINT = 'Hint: A number is even when its last bit, d, is 0: even = NOT d. The output must be called even, one bit, an output.';
  // (the lab's own texts are its file's, in the page's language)
  const lab = LABS.find((x) => x.id === 'gates-first-steps'), of = (x) => (RUN.lang === 'pt' ? x.pt : x.en);
  const said = (k, more) => [`Lab "${of(lab.title)}", step ${k} of 5: ${of(lab.steps[k - 1].title)}`, ...more];
  const at = (k, steps, hint = false) => async () => {
    const x = await labNow(page);
    // (a step done and shown says so after its title: ✓ Done)
    same([x.title.split(' ✓')[0], x.steps, !!x.hint], [of(lab.steps[k - 1].title), steps, hint], 'the lab\'s step, those done, its hint');
  };
  same(lab.steps.map((x) => x.title.en), TITLES, 'the lab\'s steps');
  await s.act('Open Project…', { name: 'UsabLab' }, () => s.a.open('UsabLab'), { lines: ['Project "UsabLab" opened (xc3s250e-4-cp132).'] });
  await s.act('Guided Labs…: First steps', {}, () => openLab(page, lab.id), { want: { active: `lab:${lab.id}` }, lines: [], expect: at(1, '·····') });
  await s.act('Check Step 1', {}, () => checkStep(page), { lines: said(1, ['Step done.']), expect: at(2, '✓····') });
  await s.act('Check Step 2', {}, () => checkStep(page), { changes: false, lines: said(2, ['Step done.']), expect: at(3, '✓✓···') });
  await s.act('Check Step 3', {}, () => checkStep(page), { changes: false, lines: said(3, ['Step done.']), expect: at(4, '✓✓✓··') });
  // (#9332: a step's warnings stay in the Warnings tab when it is checked again, and once it is done)
  const none = ['module gates has no port even', 'there is no signal uut/even in tb_gates'];
  // (c is the number's bit 1: even would be 1 for 0, 1, 4…)
  const WRONG = ['uut/even is 1 at 15 ns, not 0', 'uut/even is 0 at 25 ns, not 1', 'uut/even is 0 at 115 ns, not 0'].slice(0, 2);
  await s.act('Check Step 4: nothing drawn', {}, () => checkStep(page), {
    warnings: none.map(W), lines: said(4, [...none.map((x) => `WARNING: ${x}`), RUN.lang === 'pt' ? /^Sugestão: Um número é par/ : HINT, 'Not done yet (2 problem(s)).']), expect: at(4, '✓✓✓··', true),
  });
  const draw = { changes: false, warnings: none.map(W), lines: [] };
  await s.act('Open the schematic', {}, () => sch.open(SCH), { ...draw, changes: true, want: { active: `sch:${SCH}` } });
  await s.act('Place an INV', { at: [380, 180] }, () => sch.place('INV', 380, 180), { ...draw, expect: async () => same((await sch.getDoc()).symbols.at(-1).type, 'inv', 'the gate') });
  await s.act('The I/O marker even on its output', { at: [420, 180] }, () => sch.ioMarker(420, 180, 'even'), {
    ...draw, expect: async () => { const m = (await sch.getDoc()).ports.at(-1); same([m.name, m.dir, m.width], ['even', 'out', 1], 'the marker'); },
  });
  await s.act('A wire from c, the wrong net', {}, () => sch.addWire([[250, 380], [250, 180], [340, 180]]), draw);
  await s.act('Back to the lab', {}, () => openLab(page, lab.id), { ...draw, changes: true, want: { active: `lab:${lab.id}` } });
  await s.act('Check Step 4: from the wrong net', {}, () => checkStep(page), {
    warnings: [...none, ...WRONG].map(W), lines: said(4, [...WRONG.map((x) => `WARNING: ${x}`), RUN.lang === 'pt' ? /^Sugestão: Um número é par/ : HINT, `Not done yet (${WRONG.length} problem(s)).`]), expect: at(4, '✓✓✓··', true),
  });
  const again = { changes: false, warnings: [...none, ...WRONG].map(W), lines: [] };
  await s.act('Open the schematic', {}, () => sch.open(SCH), { ...again, changes: true, want: { active: `sch:${SCH}` } });
  // (a click on it and Delete would take the whole net c)
  await s.act('Edit ▸ Undo: the wire', {}, () => sch.undo(), { ...again, expect: async () => same((await sch.getDoc()).wires.some((w) => w.points.some((q) => q.x === 340 && q.y === 180)), false, 'the wire gone') });
  await s.act('A wire from d', {}, () => sch.addWire([[280, 300], [280, 180], [340, 180]]), again);
  await s.act('Back to the lab', {}, () => openLab(page, lab.id), { ...again, changes: true, want: { active: `lab:${lab.id}` } });
  await s.act('Check Step 4: from d', {}, () => checkStep(page), { ...again, lines: said(4, ['Step done.']), expect: at(5, '✓✓✓✓·') });
  await s.act('Type the pin in the constraints', {}, async () => {
    await page.eval((f) => window.SilinxApp.openFile(f), UCF);
    await page.waitFor((f) => window.Silinx.active?.path === f && window.Silinx.active.editor?.view, [UCF], { what: 'the constraints' });
    await page.eval(() => { const v = window.Silinx.active.editor.view; v.focus(); v.dispatch({ selection: { anchor: v.state.doc.length } }); });
    for (const ch of 'NET "even" LOC = "P7" ;') await page.type(ch);
  }, { ...again, changes: true, want: { active: `file:${UCF}` }, expect: async () => same(await page.eval(() => window.Silinx.active.editor.getValue().trimEnd().split('\n').at(-1)), 'NET "even" LOC = "P7" ;', 'the line typed') });
  await s.act('Back to the lab', {}, () => openLab(page, lab.id), { ...again, changes: true, want: { active: `lab:${lab.id}` } });
  await s.act('Check Step 5', {}, () => checkStep(page), { ...again, lines: said(5, ['Step done.', `Every step of the lab "${of(lab.title)}" is done.`]), expect: at(5, '✓✓✓✓✓') });
}, { timeout: 400000 });

uiTest('usability: an exercise: counter4 graded, a wrong design and the right one', E, async (page) => {
  await page.setViewport(1440, 900);
  const dir = path.join(ROOT, 'exercises/counter4'), read = (x) => fs.readFileSync(path.join(dir, x), 'utf8');
  const right = read('ref/counter4.vhd'), wrong = right.replace("elsif en = '1' then", 'else');
  await makeProject(env, { name: 'UsabEx', board: 'basys2', top: 'counter4', files: { 'basys2/src/counter4.vhd': wrong, 'counter4.exercise.json': read('counter4.exercise.json'), 'tests/count.vec': read('tests/count.vec'), 'ref/counter4.vhd': right, 'tb/tb_counter4.vhd': read('tb/tb_counter4.vhd') } });
  const pj = await env.server.api('GET', '/api/projects/UsabEx');
  delete pj.fileTree;
  pj.files = pj.files.filter((x) => x.path === 'basys2/src/counter4.vhd');
  await env.server.api('PUT', '/api/projects/UsabEx', pj);
  const s = new BenchSession(page, env, { file: FILE, title: 'an exercise' });
  await s.start();
  const f = flowActions(page, s.a);
  const open = async () => { const [p, i] = await tr(page, ['Project', 'Exercise…']); await page.menu(p, i); await page.waitFor((d) => window.Silinx.active?.id === 'exercise:counter4.exercise.json' && document.querySelector(d)?.dataset.ready === '1', [EX], { what: 'the exercise' }); };
  const run = async (which) => {
    const n = await page.eval(() => document.querySelectorAll('#console-log .ln').length), [l] = await tr(page, [which]);
    if (which === 'Run All Tests') { await page.click(`${EX} .ex-bar .tb-more-btn`); await page.click(`${EX} .ex-bar .tb-more-menu .asm-btn`, { text: l }); } else await page.click(`${EX} .ex-bar .asm-btn`, { text: l });
    await page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).some((x) => /^Process ".*" (completed|failed)/.test(x.textContent)), [n], { what: 'the tests run', timeout: 60000 });
  };
  const X = 'counter4.exercise.json', NEVER = '"basys2/src/counter4.vhd" Line 10: Input <en> is never used.';
  const verdicts = (status, ...v) => async () => { const x = await exNow(page); same([x.status[1], x.tests.map((r) => r.split(' | ').slice(3).join(' '))], [(await s.trs([status]))[0], v], 'its points and its tests\' verdicts'); };
  await s.act('Open Project…', { name: 'UsabEx' }, () => s.a.open('UsabEx'), { want: { top: 'counter4', rows: ['UsabEx [Circuit*]', '  Basys2 [VHDL-93] (xc3s250e-4-cp132)', '    ▲counter4 [VHDL-93*]'] }, lines: ['Project "UsabEx" opened (xc3s250e-4-cp132).'] });
  await s.act('Exercise…', {}, open, { want: { active: `exercise:${X}` }, lines: [], expect: verdicts('100 points', '30 ', '40 ', '20 ', '10 ') });
  await s.act('Run Visible Tests: the enable not read', {}, () => run('Run Visible Tests'), {
    warnings: [W(NEVER)],
    lines: [`Started : "Run Visible Tests" (${X}).`, 'UsabEx: 10 / 40 points (Wrong Answer), the visible tests', `  WARNING: ${NEVER}`, '  - count (Counting and the reset): WA Wrong Answer, 0 / 30',
      '      cycle 4 (vectors line 7): q is 0100, expected 0011', '      cycle  rst  en  q (expected / obtained)', '          1  0  1  0001 / 0001', '          2  0  1  0010 / 0010', '          3  0  1  0011 / 0011',
      '          4  0  0  0011 / 0100 <', '          5  0  0  0011 / 0101 <', '  + impl (Synthesis: no latch, at most 4 flip-flops): AC Accepted, 10 / 10', 'Process "Run Visible Tests" completed: 10 / 40 points.'],
    expect: verdicts('10 / 40 points', '0 / 30 WA', '40 ', '20 ', '10 / 10 AC'),
  });
  // (#9332: this warning stays once the design is right)
  await s.act('Type the enable', {}, async () => {
    await page.eval(() => window.SilinxApp.openFile('basys2/src/counter4.vhd'));
    await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/counter4.vhd' && window.Silinx.active.editor?.view, [], { what: 'the design' });
    await f.replaceTyped('else', "elsif en = '1' then");
  }, { want: { active: 'file:basys2/src/counter4.vhd' }, warnings: [W(NEVER)], lines: [], expect: async () => same(await page.eval(() => window.Silinx.active.editor.getValue()), right, 'the design corrected') });
  await s.act('Exercise…', {}, open, { want: { active: `exercise:${X}` }, warnings: [W(NEVER)], lines: [] });
  await s.act('Run All Tests', {}, () => run('Run All Tests'), {
    changes: false, warnings: [W(NEVER)],
    lines: [`Started : "Run All Tests" (${X}).`, 'UsabEx: 100 / 100 points (Accepted)', '  + count (Counting and the reset): AC Accepted, 30 / 30', '  + random (Random inputs against the reference): AC Accepted, 40 / 40 [hidden]',
      '  + bench (The wrap and the reset while counting): AC Accepted, 20 / 20 [hidden]', '  + impl (Synthesis: no latch, at most 4 flip-flops): AC Accepted, 10 / 10', 'Process "Run All Tests" completed: 100 / 100 points.'],
    expect: verdicts('100 / 100 points', '30 / 30 AC', '40 / 40 AC', '20 / 20 AC', '10 / 10 AC'),
  });
}, { timeout: 300000 });
