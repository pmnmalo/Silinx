// SSim's wave configuration (#1019): the wave window's rows (the signals, their order and radix, the dividers, the
// groups) and the markers, as a .wcfg file (core/wcfg.js). Save Wave Configuration hands the text to the app, which
// writes it to a file of the project; Load Wave Configuration applies a file's to the current simulation (a signal the
// design does not have is said in the console and left out). opts.wcfg: { save(text) → its name | null, load() →
// { name, text } | null, autosave(text) → its name, initial: { name, text } | null }; without it the toolbar has no such
// buttons. Every change of the waves (a signal added, removed, moved, its radix, a bus expanded, a divider, a group, a
// marker) is saved at once through autosave (#9136: the simulated module's own .wcfg), as a drawing's edits are, and
// `initial`, the file saved last, is what the window opens with.
import { placeWcfg, readWcfg, wcfgSignal, writeWcfg } from '/core/wcfg.js';

const APP = { app: true };   // (its console's lines: the application's, in the interface's language, #5223)

/** { wcfgText, applyWcfg, saveWcfg, loadWcfg } of mountISim, through its API (isim-api.js). */
export function mountWcfg(ctx) {
  const { opts, st, design, newRow, rebuildFlat, invalidate, logLine, root, cleanups } = ctx;

  /** The wave window's configuration as a .wcfg file's text. */
  function wcfgText() {
    const sig = r => wcfgSignal(r.sig, r);
    const row = r => r.kind === 'div' ? { kind: 'div', name: r.name }
      : r.kind === 'group' ? { kind: 'group', name: r.name, expanded: r.expanded !== false, rows: st.rows.filter(m => m.group === r.id).map(row) }
        : sig(r);
    return writeWcfg({ tops: design.top ? [design.top.name] : [], rows: st.rows.filter(r => r.group == null).map(row), markers: st.markers.map(m => m.t) });
  }

  /** A .wcfg file's configuration applied to the wave window (name: the file's, for the console). */
  function applyWcfg(text, name = 'the wave configuration') {
    const cfg = readWcfg(text);
    const { rows: placed, missing } = placeWcfg(cfg.rows, design.signals, design.blocks);
    const rows = [];
    const add = (r, group) => {
      let row;
      if (r.kind === 'div') row = { id: st.rowSeq++, kind: 'div', name: r.name };
      else if (r.kind === 'group') {
        row = { id: st.rowSeq++, kind: 'group', name: r.name, expanded: r.expanded };
        rows.push(row);
        for (const c of r.rows) add(c, row.id);
        return;
      } else row = newRow(r.sig, { radix: r.radix, expanded: r.expanded });
      if (group != null) row.group = group;
      rows.push(row);
    };
    for (const r of placed) add(r, null);
    st.rows = rows;
    st.sel.clear();
    st.markers = cfg.markers.map(t => ({ id: st.markerSeq++, t }));
    st.activeMarker = st.markers[st.markers.length - 1] || null;
    rebuildFlat(); invalidate();
    showName(name);
    for (const p of missing) logLine(`WARNING: ${p} is not a signal of this design: not shown`, 'warning', APP);
    const n = rows.filter(r => r.kind === 'sig').length;
    logLine(`Wave configuration ${name} loaded: ${n} signal${n === 1 ? '' : 's'}, ${st.markers.length} marker${st.markers.length === 1 ? '' : 's'}`, 'info', APP);
    return { signals: n, missing };
  }

  async function saveWcfg() {
    try {
      const name = await opts.wcfg?.save(wcfgText());
      if (name) { logLine(`Wave configuration saved to ${name}`, 'info', APP); showName(name); }
    } catch (e) { logLine(`ERROR: the wave configuration was not saved: ${e.message}`, 'error', APP); }
  }
  async function loadWcfg() {
    try {
      const f = await opts.wcfg?.load();
      if (f) applyWcfg(f.text, f.name);
    } catch (e) { logLine(`ERROR: the wave configuration was not loaded: ${e.message}`, 'error', APP); }
  }

  // the file the waves are in, above the names (Default.wcfg until one is loaded or saved)
  function showName(name) { const el = root?.querySelector('.isim-wcfg'); if (el && /\.wcfg$/i.test(name)) el.textContent = name.replace(/^.*\//, ''); }

  // the waves saved at each change (#9136): their key (the rows, their radix, expansion and groups, the markers) read
  // at each frame drawn, its change written a moment later (a drag of a marker, many frames: one write), and at once
  // when the window closes
  const wavesKey = () => JSON.stringify([st.rows.map(r => [r.kind, r.name ?? null, r.sig?.path ?? null, r.radix ?? null, !!r.expanded, r.group ?? null]), st.markers.map(m => m.t)]);
  let savedKey = null, timer = 0;
  function flushWaves() {
    if (!timer) return;
    clearTimeout(timer); timer = 0;
    Promise.resolve().then(() => opts.wcfg.autosave(wcfgText())).then(name => { if (name) showName(name); },
      e => logLine(`ERROR: the wave configuration was not saved: ${e.message}`, 'error', APP));
  }
  function watchWaves() {
    if (!opts.wcfg?.autosave) return;
    const k = wavesKey();
    if (savedKey == null || k === savedKey) { savedKey = k; return; }
    savedKey = k;
    clearTimeout(timer);
    timer = setTimeout(flushWaves, 300);
  }
  cleanups?.push(flushWaves);
  // the waves saved last, over the default ones, as the window opens (its key the saved one: nothing written)
  function openWaves() {
    if (!opts.wcfg?.initial) return;
    const { name, text } = opts.wcfg.initial;
    try { applyWcfg(text, name); } catch (e) { logLine(`ERROR: the wave configuration was not loaded: ${e.message}`, 'error', APP); }
    savedKey = null;   // (the next frame's key the saved one)
  }

  return { wcfgText, applyWcfg, saveWcfg, loadWcfg, watchWaves, openWaves };
}
