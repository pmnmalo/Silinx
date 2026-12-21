// UI (#9355): a project of format 7 with no device of its own and no bench, or a bench that does not read, opens whole:
// imported from a zip, its opening line says no device on its bench, then the trust notice with its Trust Project button
// and the import's own lines and warnings; opened again, the same. In both editions' page (one code, web/js/project.js).
// The warnings and errors asserted exactly.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { setupUi, uiTest } from './harness.js';
import { FILE, openImport } from './zip-helpers.js';
import { createZip } from '../../core/zip.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const codec = { deflate: (d) => zlib.deflateRawSync(d), inflate: (d, l) => zlib.inflateRawSync(d, { maxOutputLength: l }) };
const TOP = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (a : in std_logic; y : out std_logic); end;\narchitecture rtl of top is begin y <= a; end;\n';
const lines = async (page) => (await page.consoleText()).split('\n');
const problems = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));

for (const [name, bench, said] of [['NoBench', null, []], ['BadBench', '{ not json', []]]) {
  uiTest(`#9355 a project of format 7 with no device, its bench ${bench ? 'not read' : 'missing'}: imported and opened whole, its warnings and its Trust Project button shown`, E, async (page) => {
    const pj = { name, version: 7, top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }, { path: 'src/gone.vhd', lang: 'vhdl', role: 'design' }], constraints: null };
    const zip = path.join(env.tmp, `${name}.zip`);
    await fs.writeFile(zip, await createZip([{ path: 'silinx.json', data: JSON.stringify(pj) }, { path: 'src/top.vhd', data: TOP }, ...(bench ? [{ path: 'bench.circ.json', data: bench }] : [])], codec));
    await openImport(page);
    await page.setFiles(FILE, [zip]);
    await page.fill('.dlg-overlay input[type=text]', name);
    await page.dialogButton('Import');
    await page.waitConsole(new RegExp(`Imported Silinx project '${name}'`));
    const opened = `Project "${name}" opened (no device on its bench).`;
    const l = await lines(page);
    assert.ok(l.includes(opened), l.join('\n'));
    assert.ok(l.some((x) => x.startsWith(`Project "${name}" came from outside (imported)`)), l.join('\n'));
    assert.equal(await page.eval(() => document.querySelectorAll('#console-log .ln-trust:not(:disabled)').length), 1);
    assert.deepEqual(await problems(page), [...said, 'WARNING: files listed in silinx.json but not in the zip: src/gone.vhd']);
    // opened again
    await page.eval((n) => window.SilinxApp.openProject(n), name);
    await page.waitFor((t) => document.querySelector('#console-log').textContent.split(t).length > 2, [opened], { what: 'opened again' });
    assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
  });
}
