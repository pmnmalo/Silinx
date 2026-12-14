// UI: Try it's board fitted to its room (#5118; the Board Emulator's until #8051 phase 6, on the bench's Try it since
// #8372): the first time Try it's panel opens, the bench's drawing is fitted once more to the room the panel leaves it, the
// whole board in view above the panel, in a large window and in a laptop's (#8459: before, fitted before the panel opened,
// part of the board under it); a drawing zoomed or panned by hand before it is left as it is.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { folderBase } from '../../core/import-source.js';
import { tryOwnOnBench, boardArtOf, BENCH_DOC } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// a counter on the 8 LEDs
const BLINK = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity blink is
  port (clk : in std_logic; led : out std_logic_vector(7 downto 0));
end blink;
architecture rtl of blink is
  signal q : unsigned(31 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then q <= q + 1; end if;
  end process;
  led <= std_logic_vector(q(31 downto 24));
end rtl;
`;

/** A project on `board` with the counter, opened. */
async function projectOn(page, board, name) {
  // (its file in the board's folder, #7200)
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { [`${folderBase(board)}/src/blink.vhd`]: BLINK }, top: 'blink' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
}

/** The board's drawing and the canvas the Try it panel leaves (their boxes on the screen), the view's transform and zoom. */
const view = (page, sel) => page.eval((s) => {
  const art = document.querySelector(s), svg = art.closest('svg.circuit-editor') ?? art.ownerSVGElement.closest('svg') ?? art.ownerSVGElement;
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const panel = document.querySelector('.doc:not([hidden]) .try-panel');
  return { board: box(art), canvas: box(svg), panel: panel && !panel.hidden ? box(panel) : null,
    transform: document.querySelector('.doc:not([hidden]) .circ-world').getAttribute('transform') };
}, sel);
// (the whole board within the canvas, none of it under the panel; and as large as it fits: most of its width or height,
// the rest the drawing's margin and the part's label)
function whole(v, what) {
  const { board: b, canvas: c } = v;
  assert.ok(b.l >= c.l - 1 && b.t >= c.t - 1 && b.r <= c.r + 1 && b.b <= c.b + 1, `${what}: the whole board in view ${JSON.stringify(v)}`);
  if (v.panel) assert.ok(b.b <= v.panel.t + 1, `${what}: none of it under the panel ${JSON.stringify(v)}`);
  assert.ok(b.r - b.l >= 0.8 * (c.r - c.l) || b.b - b.t >= 0.8 * (c.b - c.t), `${what}: as large as it fits ${JSON.stringify(v)}`);
}
/** Until the drawing's view stays as it is (its fit done): it. */
async function steady(page, sel) {
  for (let last = null; ;) {
    await new Promise((r) => setTimeout(r, 400));
    const v = await view(page, sel);
    if (last && v.transform === last.transform) return v;
    last = v;
  }
}

// each board in each window: the whole board above Try it's panel (the canvas fitted around a board and its margin: the
// bench's drawing, its part's label under it)
const CASES = [['basys2', 2560, 1600], ['nexys2', 1400, 900], ['basys2', 1100, 700], ['arty-a7', 1400, 900]];
uiTest('#5118 #8459 Try it\'s panel opened: the board fitted once more, whole above the panel, in a large window and in a laptop\'s', E, async (page) => {
  for (const [board, w, h] of CASES) {
    await page.setViewport(w, h);
    await projectOn(page, board, `Size-${board}-${w}`);
    const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
    whole(await steady(page, sel), `${board} in ${w}×${h}`);
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
}, { ui: 'silinx', timeout: 600000 });

// a view set by hand before Try it: zoomed in (its toolbar's Zoom In), panned (a trackpad's two fingers); Try it leaves it
for (const by of ['zoomed', 'panned']) {
  uiTest(`#8459 the bench's drawing ${by} by hand: Try it's panel opened leaves its view as it is`, E, async (page) => {
    await page.setViewport(1400, 900);
    await projectOn(page, 'basys2', `Hand-${by}`);
    await page.eval(async (p) => { await (await import('/js/drawings.js')).openCircuit(p); }, BENCH_DOC.slice('circ:'.length));
    await page.waitFor((d) => window.Silinx.active?.id === d && !!document.querySelector('.doc:not([hidden]) .circ-board-art'), [BENCH_DOC], { what: 'the bench drawn' });
    if (by === 'zoomed') await page.click('.doc:not([hidden]) button[title^="Zoom In"]');
    else {
      const at = await page.eval(() => { const r = document.querySelector('.doc:not([hidden]) svg.circuit-editor, .doc:not([hidden]) .circ-canvas svg').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: at.x, y: at.y, deltaX: 40.5, deltaY: 30.5 });
    }
    const before = (await page.eval(() => document.querySelector('.doc:not([hidden]) .circ-world').getAttribute('transform')));
    const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
    const v = await steady(page, sel);
    assert.ok(v.panel, 'Try it\'s panel open');
    assert.equal(v.transform, before, `its view as set by hand (${by})`);
  }, { ui: 'silinx', timeout: 240000, ...(by === 'panned' ? { skip: chromeOnly } : {}) });   // (CDP's wheel: Chrome only)
}
