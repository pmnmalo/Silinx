// SSim's status line and cursor (#405: out of mountISim in isim.js): the documents' status line (statusLine(), #8953),
// fields only, what the simulation is now: its state (running and how far, stopped at a line, finished), the marker's
// delta, the simulated time; the run buttons enabled while no run is going on; the cursor set, the markers added and
// removed, the cursor moved to the previous or next transition of the selected signals. Messages are the console's.
import { clamp, fmtTime, lowerBound } from './isim.js';

/** { addMarker, jumpEdge, removeMarker, setCursor, setRunState, updateStatus } of mountISim (objDirty(): its current values). */
export function mountStatus(ctx) {
  const {
    $, btns, ensureVisible, invalidate, itemWave, line, logLine, objDirty, selectedItems, sim, st, setObjDirty
  } = ctx;
  // (a refusal said in the console, the application's line, #8941: never in the status line alone)
  const refuse = (text) => logLine(text, 'warning', { app: true });

  // ---------------------------------------------------------------- status
  // (the state: '' idle, 'Running...', 'Stopped at <file>:<line>', 'Finished', 'Stopped with an error')
  let state = '';
  function updateStatus() {
    $('.isim-cursor-info').textContent = `Cursor: ${fmtTime(st.cursor)}`;
    btns.brk.disabled = !st.running;
    for (const k of ['restart', 'runAll', 'runFor', 'step']) btns[k].disabled = st.running;
    const f = st.running && Number.isFinite(st.runTarget) ? clamp((sim.now - st.runStart) / Math.max(1, st.runTarget - st.runStart), 0, 1) : null;
    line.set([
      { text: st.running ? 'Running...' : state, cls: 'isim-st-state' },
      f !== null && { text: `${Math.floor(f * 100)} %`, cls: 'isim-st-progress', noI18n: true },
      st.activeMarker && { text: `Marker: ${fmtTime(st.activeMarker.t)}   Δ = ${fmtTime(Math.abs(st.cursor - st.activeMarker.t))}`, cls: 'isim-st-delta' },
      { text: `Sim Time: ${sim.now.toLocaleString('en-US')} ps`, cls: 'isim-st-time' }
    ].filter(Boolean));
  }
  function setRunState(s) { state = s; updateStatus(); }

  // ---------------------------------------------------------------- cursor / markers / edges
  function setCursor(t) {
    st.cursor = Math.max(0, Math.round(t));
    setObjDirty(true); invalidate(false);
  }
  function addMarker(t) {
    const m = { id: st.markerSeq++, t: Math.round(t) };
    st.markers.push(m); st.activeMarker = m; invalidate(false);
    return m;
  }
  function removeMarker(m) {
    st.markers = st.markers.filter(x => x !== m);
    if (st.activeMarker === m) st.activeMarker = st.markers[st.markers.length - 1] || null;
    invalidate(false);
  }
  function jumpEdge(dir) {
    const its = selectedItems().filter(f => f.row.kind === 'sig' && f.row.sig.wave);
    if (!its.length) { refuse('Previous / Next Transition: select a signal in the wave window first'); return; }
    let best = null;
    for (const it of its) {
      const w = itemWave(it);
      let t;
      if (dir > 0) { const i = lowerBound(w.t, st.cursor + 1); t = i < w.t.length ? w.t[i] : null; }
      else { const i = lowerBound(w.t, st.cursor) - 1; t = i >= 0 && w.t[i] > 0 ? w.t[i] : (i >= 0 && w.t[i] === 0 && st.cursor > 0 ? 0 : null); }
      if (t != null && t <= sim.now && (best === null || (dir > 0 ? t < best : t > best))) best = t;
    }
    if (best === null) { refuse(`Previous / Next Transition: no ${dir > 0 ? 'later' : 'earlier'} transition of the selected signals`); return; }
    setCursor(best); ensureVisible(best);
  }

  return { addMarker, jumpEdge, removeMarker, setCursor, setRunState, updateStatus };
}
