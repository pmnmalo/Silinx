// The schematic editor's Try it (#405: out of mountSchEditor in sch-editor.js): the drawing's live simulation
// started (web/js/sch-live.js on core/schlive.js) and left, and the problems of a check or of a refused Try it shown in
// the console, in every interface (a silinx-diagnostics event: web/js/tasks-check.js, #993, #2805), each one taking the
// view to what it is about.
import { h } from './dom.js';
import { symbolBox } from '/core/schdoc.js';
import { KEYS, clone } from './sch-editor.js';
import { adoptOps, recordLive, replayLive, replayPlan, tryOps } from '/core/collab-try.js';
import { fmtValue } from '/core/schlive.js';

/** { enterSim, leaveSim, showDiags, tryState, setTryState, sourcesChanged } of mountSchEditor (destroyed(), doc(), genLang(), lastDiags(), live(), liveStarting(), modules(), nl(), sel(), tool(), view(), wireDraw(): its current values). */
export function mountSchTry(ctx) {
  const {
    container, opts, pushInto, canPushInto, canSim, canvas, centerOn, contentG, destroyed, doc, finishWire, flash, genLang, hint,
    lastDiags, live, liveStarting, modules, nl, render, renderProps, sel, setTool, sides, simBar, simG, tool, updateStatus,
    view, wireDraw, setLive, setLiveStarting, setLastDiags, setSel
  } = ctx;

  // ---------------- live simulation (Logisim style): web/js/sch-live.js on core/schlive.js
  // the inputs' values of the last Try it of this schematic, for the next one (#2106): in memory, while it is open
  let lastInputs = null;
  let steps = null;   // (its steps since it started, as live sharing sends them, #4244: core/collab-try.js tryOps)
  // the sources Try it was built from, [path, text] (#4601: a compile of the same texts leaves it running)
  let builtFrom = null;
  const pairs = sources => (sources || []).map(s => [s.path, s.text]);
  /** Whether the project's sources (`opts.simSources()`) are no longer those Try it was built from. */
  const sourcesChanged = () => {
    const now = pairs(opts.simSources ? opts.simSources() : []);
    return !builtFrom || now.length !== builtFrom.length || now.some(([p, t], i) => p !== builtFrom[i][0] || t !== builtFrom[i][1]);
  };
  simBar.onClose = () => leaveSim();   // (Try it's ✕, web/js/sch-dom.js)
  const toCanvas = pt => ({ x: pt.x * view().s + view().tx, y: pt.y * view().s + view().ty });
  async function enterSim() {
    if (live() || liveStarting() || !canSim || destroyed()) return;
    if (wireDraw()) finishWire();
    if (tool() !== 'select') setTool('select');
    setLiveStarting(true);
    flash('Building the circuit\'s model…');
    try {
      const [{ startLiveSim }, sources] = await Promise.all([import('./sch-live.js'), Promise.resolve(opts.simSources ? opts.simSources() : [])]);
      if (destroyed() || live()) return;
      const res = startLiveSim({
        doc: clone(doc()), modules: modules(), sources: sources || [], lang: opts.simLang || genLang(), generics: opts.simGenerics?.(), h,
        layer: simG, content: contentG, bar: simBar, canvas, toCanvas, onExit: leaveSim, inputs: lastInputs,
        onRepaint: () => opts.onLiveUpdate?.(), pushInto, canPushInto,
      });
      if (!res.ok) {
        setLastDiags(res.diagnostics?.length ? res.diagnostics : res.errors.map(message => ({ severity: 'error', message })));
        hint.hidden = true;
        showDiags('Try it');
        updateStatus();
        return;
      }
      setLive(res.ctl);
      builtFrom = pairs(sources);
      steps = tryOps(res.ctl.inputValues());
      recordLive(res.ctl.live, steps);
      sel().clear();
      hint.hidden = true;
      // (its panel below the drawing, the side panels collapsed, the view as it was, #8138)
      simBar.dock.bottom(); sides?.start();
      container.classList.add('sim-mode');
      render(); renderProps();
      opts.onSimulate?.(true);
    } catch (err) {
      console.error(err);
      setLastDiags([{ severity: 'error', message: err.message }]);
      showDiags('Try it');
    } finally { setLiveStarting(false); }
  }
  function leaveSim() {
    if (!live()) return;
    lastInputs = live().inputValues();
    live().destroy();
    setLive(null);
    steps = null; builtFrom = null;
    container.classList.remove('sim-mode');
    sides?.end();
    render(); renderProps();
    opts.onSimulate?.(false);
    opts.onLiveUpdate?.();   // (its end: a composition opened from it keeps its own, #4808)
    container.focus({ preventScroll: true });
  }
  function showDiags(what = 'Check Schematic') {
    container.dispatchEvent(new CustomEvent('silinx-diagnostics', { bubbles: true, detail: { what, name: doc().name, diags: lastDiags(), focus: focusDiag } }));
  }
  function focusDiag(d) {
    const r = d.ref || {};
    const k = r.kind === 'symbol' ? 'sym' : r.kind;
    if (k && KEYS[k] && r.id && doc()[KEYS[k]].some(o => o.id === r.id)) setSel(new Set([`${k}:${r.id}`]));
    let x = d.x, y = d.y;
    if (x == null && r.kind === 'symbol') { const s = doc().symbols.find(o => o.id === r.id); if (s) { const b = symbolBox(s, modules()); x = b.x + b.w / 2; y = b.y + b.h / 2; } }
    if (x == null && r.kind === 'port') { const p = doc().ports.find(o => o.id === r.id); if (p) { x = p.x; y = p.y; } }
    if (x == null && d.net && nl()) { const n = nl().nets.find(q => q.name === d.net); const w = n && doc().wires.find(q => q.id === n.wires[0]); if (w) { x = w.points[0].x; y = w.points[0].y; } }
    if (x != null) centerOn(x, y);
    render(); renderProps();
  }

  // ---------------- shared live (#4244, web/js/collab-try.js): the owner's Try it as its steps, replayed by its follower
  function tryState() {
    if (!live() || !steps) return null;
    const L = live().live, val = id => { const v = L.portValue(id); return v == null ? '?' : fmtValue(v, 'dec'); };
    const ports = dir => Object.fromEntries(doc().ports.filter(p => dir.includes(p.dir)).slice(0, 64).map(p => [p.name, val(p.id)]));
    return { kind: 'sch', sum: { state: null, steps: steps.n, inputs: ports(['in', 'inout']), outputs: ports(['out']) }, ...steps.wire() };
  }
  async function setTryState(o, applied) {
    if (!o) { leaveSim(); return null; }
    if (!live()) await enterSim();
    if (!live()) return null;
    const plan = replayPlan(applied, o), L = live().live;
    if (plan.restart) { L.reset({ inputs: true }); L.restoreInputs(o.base); }
    replayLive(L, plan.ops);
    if (steps) adoptOps(steps, o);
    live().update(true);
    return plan;
  }

  // Try it with the inputs given (a composition's, from its symbol's pins, #4808): started with them, or set; then
  // after(LiveSim) (its outputs forced to a counter's count, #4811)
  async function tryWith(inputs, after = null) {
    lastInputs = inputs;
    if (!live()) await enterSim();
    else { live().live.reset({ inputs: true }); live().live.restoreInputs(inputs); }
    if (!live()) return;
    after?.(live().live);
    live().update(true);
  }

  return { enterSim, leaveSim, showDiags, tryState, setTryState, sourcesChanged, tryWith };
}
