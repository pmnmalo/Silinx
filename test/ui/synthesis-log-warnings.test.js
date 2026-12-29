// UI (#11158): the warnings of a design's elaboration in a build. Synthesize of the project's top runs Check Syntax first, which
// says them: listed once, the build told so (`checked`); a device of the bench's the same (#11281). Every device's build at once
// (Implement Bench) has no Check Syntax before it: its log says them, a line in the interface's language, a link to its file and line.
// The log's lines are a stand-in job's.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const FILE = 'basys2/src/top.v';
const TOP = "module gate2(input a, input b, output y);\n  assign y = a | b;\nendmodule\nmodule top(input a, output y);\n  gate2 u (.a(a), .y(y));\nendmodule\n";
const SAID = `WARNING:Silinx - "${FILE}" line 5: input port 'b' of 'u' is not connected`;
const settled = (page) => page.eval(() => new Promise((r) => setTimeout(r, 120)));   // (the tabs drawn at most every 50 ms)

uiTest('#11158 a build\'s warnings of the design: said by Check Syntax or by its log, once, in Portuguese too', E, async (page) => {
  await makeProject(env, { name: 'LogWarn', board: 'basys2', top: 'top', files: { [FILE]: TOP } });
  await page.openProject('LogWarn');
  await page.eval(async (line) => {
    const { api } = await import('/js/api.js');
    window.__was = Object.fromEntries(['implement', 'job'].map((n) => [n, [Object.hasOwn(api, n), api[n]]]));
    window.__asked = [];
    api.implement = async (name, body) => { window.__asked.push(body); window.__lines = body.checked ? [] : [line]; return { job: 'stand-in' }; };
    api.job = async () => ({ status: 'ok', error: null, lines: window.__lines, next: 1 });
  }, SAID);
  try {
    // the top's: Check Syntax first, the build told that its warnings are said
    await page.eval(async () => (await import('/js/implement.js')).runImpl('top', ['synth']));
    await settled(page);
    const listed = () => page.eval(() => window.Silinx.diags.filter((d) => /is not connected/.test(d.message)).map((d) => [d.severity, d.file, d.line]));
    assert.deepEqual(await listed(), [['warning', FILE, 5]]);
    assert.equal(await page.eval(() => window.__asked.at(-1).checked), true);
    // a device's of a bench of several: its Check Syntax first too, its warnings said once (#11281)
    await makeProject(env, { name: 'LogWarnPair', board: 'basys2', top: 'top', files: { [FILE]: TOP } });
    const bench = JSON.parse(await env.server.api('GET', '/api/projects/LogWarnPair/file?path=bench.circ.json', undefined, { text: true }));
    bench.parts.push({ id: 'U9', type: 'fpga-basys2', x: 900, y: 0, label: 'other' });
    await env.server.api('PUT', '/api/projects/LogWarnPair/file?path=bench.circ.json', JSON.stringify(bench));
    await page.openProject('LogWarnPair');
    const lines = () => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((x) => x.textContent).filter((t) => /input port 'b' of 'u' is not connected/.test(t)));
    const runOf = (node, name) => page.eval(async (n, what) => { (await import('/js/console.js')).clearConsole(); await (await import('/js/bench-implement-ui.js')).runNodeImpl(n, ['synth'], what); }, node, name);
    await runOf('basys2', 'Synthesize');
    await settled(page);
    assert.deepEqual(await listed(), [['warning', FILE, 5]]);
    const said = await lines();
    assert.equal(said.length, 1, said.join('\n'));
    assert.notEqual(said[0], SAID, 'Check Syntax\'s line, not the build\'s');
    assert.equal(await page.eval(() => window.__asked.at(-1).checked), true);
    // every device's: no Check Syntax, its log says them
    await runOf('*', 'Implement Bench');
    await settled(page);
    assert.equal(await page.eval(() => 'checked' in window.__asked.at(-1)), false);
    const line = () => page.eval(() => { const l = [...document.querySelectorAll('#console-log .ln')].find((x) => /"basys2\/src\/top\.v" (line|linha) 5: /.test(x.textContent)); return l && { text: l.firstChild.nodeValue, link: l.classList.contains('mc-link'), at: l.message.location }; });
    assert.deepEqual(await line(), { text: SAID, link: true, at: { file: FILE, line: 5 } });
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((x) => x.textContent.includes(`"basys2/src/top.v" linha 5: o porto de entrada 'b' de 'u' não está ligado`)), [], { what: 'the line in Portuguese' });
    assert.equal((await line()).text, `WARNING:Silinx - "${FILE}" linha 5: o porto de entrada 'b' de 'u' não está ligado`);
  } finally {
    await page.eval(async () => {
      (await import('/js/i18n.js')).setLanguage('en');
      const { api } = await import('/js/api.js');
      for (const [n, [had, f]] of Object.entries(window.__was)) { if (had) api[n] = f; else delete api[n]; }
    });
  }
});
