// UI (#7961): a multi-device project's bench has two writers in its Circuit editor, a board's node saved as it is placed
// (saveSystem) and the editor's own Save; each reads the bench, compares it with what this page wrote last, then writes it
// with its If-Match (web/js/drawings.js writeBench, benchChanged). They take turns: one reads only once the other's write is
// done, so neither takes the other's write for a change by another window ("changed meanwhile"). The test holds the node's
// write until the Save has read the bench (a hook in the page's fetch): before, the Save read the bench as it was, wrote
// over the node's with a stale If-Match, and was refused, said in an ERROR; now the Save waits its turn (the hook lets the
// held write go after a while), both are written, nothing said.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const F = 'bench.circ.json', ED = '.doc:not([hidden]) .circuit-editor';
const errors = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(ERROR|ERRO)\b/.test(l));

uiTest('#7961 a board placed (its node\'s save) and the bench\'s Save at once: one after the other, both written, no "changed meanwhile"', E, async (page) => {
  await makeProject(env, { name: 'Turns', template: 'uart-avr' });
  const file = path.join(env.server.workspace, 'Turns', F);
  await page.setViewport(1440, 900);
  await page.openProject('Turns');
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), F);
  await page.waitFor((f) => window.Silinx.active?.id === `circ:${f}` && !!window.Silinx.active.circuitEditor, [F], { what: 'the bench in the Circuit editor' });
  // (its parts drawn: a multi-device bench opens on its components, #6590)
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn.active`), [ED], { what: 'its components' });
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="terminal"]`), [ED], { what: 'the Instruments' });
  // the hook: the bench's first write held; the next writer's read of the bench (its check before it writes: writeBench's,
  // benchChanged's, known by its caller) answered as the server has it, then the held write let go and done, then that
  // read's answer given (the writer's view the bench before the held write); else let go after 3 s (the writer waiting its
  // turn)
  await page.eval(() => {
    const f0 = window.fetch, bench = (u) => /[?&]path=bench\.circ\.json(&|$)/.test(String(u));
    let release = null;
    window.__turns = { held: false, readDuring: false };
    window.fetch = async function (u, o) {
      const m = String(o?.method || 'GET').toUpperCase();
      if (m === 'PUT' && bench(u) && !window.__turns.held) {
        window.__turns.held = true;
        await new Promise((r) => { release = r; setTimeout(r, 3000); });
        return f0.apply(this, arguments);
      }
      if (m === 'GET' && bench(u) && window.__turns.held && release && /writeBench|benchChanged/.test(new Error().stack)) {
        const go = release; release = null;
        window.__turns.readDuring = true;
        const res = await f0.apply(this, arguments), text = await res.text();
        go();
        await new Promise((r) => setTimeout(r, 300));   // (the held write done)
        return new Response(text, { status: res.status, headers: res.headers });
      }
      return f0.apply(this, arguments);
    };
  });
  // a terminal placed: its node's save (saveSystem), its write held
  await page.click(`${ED} .circ-lib-part[data-part="terminal"]`);
  await page.eval((ed) => { const s = document.querySelector(`${ed} .circ-canvas`), r = s.getBoundingClientRect(); const at = { bubbles: true, button: 0, clientX: r.left + r.width * 0.8, clientY: r.top + r.height * 0.2 }; s.dispatchEvent(new PointerEvent('pointerdown', at)); s.dispatchEvent(new PointerEvent('pointerup', at)); }, ED);
  await page.waitFor(() => window.__turns.held, [], { what: 'the node\'s write held' });
  // the bench's Save meanwhile (the Uno's firmware renamed)
  await page.eval(() => { const d = window.Silinx.active, m = d.circuitEditor.getModel(); m.parts.find((q) => q.label === 'uno').firmware = 'uno/mine.hex'; d.circuitEditor.setModel(m); window.SilinxApp.setDirty(d, true); return window.SilinxApp.saveAll(); });
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved', timeout: 15000 });
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual([saved.parts.find((p) => p.label === 'uno')?.firmware, saved.parts.some((p) => p.type === 'terminal')], ['uno/mine.hex', true]);
  assert.deepEqual(await errors(page), []);
});
