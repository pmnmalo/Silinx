// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// try_it's `scopes` on an FPGA of the run (#5383): its box's oscilloscope, as the bench's Try it shows it in the FPGA's
// side panel (web/js/emulator-scope.js), on either engine (core/bench-emu-watch.js scopeWaves: the event-driven engine's
// waveforms, the compiled one's probes): its channels (ch1, ch2: a one-bit signal or a vector's bit, by its name from the
// top, core/emulator-view.js scopeChoices) and its settings, the project's (silinx.json's `emulator`) under those given;
// recorded from the run's start, its screen at the end (core/scope.js scopeScreen), each channel's measurements said.
import { scopeChoices, emulatorViewOf, EMU_SCOPE, EMU_VOLTS } from '../core/emulator-view.js';
import { scopeSettings, scopeSettingError, scopeValue, SCOPE_PROPS } from '../core/circuit-scope.js';
import { scopeWaves } from '../core/bench-emu-watch.js';
import { waveTrace, scopeScreen, measureText } from '../core/scope.js';
import { toolError } from './mcp-util.js';

/**
 * try_it's `scopes` split: those of the run's FPGAs (`sys`'s nodes with a module, `designs` their elaborated designs, `pj`
 * the project's description) as { id: { chans: [{ name, bit, sig } | null, …], settings } }, and the others (the bench's
 * oscilloscopes', checked by the caller) as they are; `ids`: the run's FPGAs' (the refusals' list).
 */
export function fpgaScopes(sys, designs, scopes, pj = null) {
  const fpgas = sys.nodes.filter((n) => n.module && designs[n.module]), out = {}, rest = {};
  const ids = fpgas.map((n) => n.id);
  if (scopes == null || typeof scopes !== 'object' || Array.isArray(scopes)) return { fpga: out, rest: scopes, ids };
  for (const [id, v] of Object.entries(scopes)) {
    const n = fpgas.find((x) => x.id === id);
    if (!n) { rest[id] = v; continue; }
    if (v == null || typeof v !== 'object' || Array.isArray(v)) throw toolError(`scopes: ${id}: { ch1, ch2, setting: value }`);
    const d = designs[n.module], all = scopeChoices(d), saved = emulatorViewOf(pj, n.module).scope ?? {}, pre = `${d.top.path || d.top.name}.`;
    for (const [k, x] of Object.entries(v)) {
      if (k === 'ch1' || k === 'ch2') continue;
      if (!SCOPE_PROPS.includes(k)) throw toolError(`scopes: ${id}.${k}: not a setting of the oscilloscope (ch1, ch2, ${SCOPE_PROPS.join(', ')})`);
      const e = scopeSettingError(k, x);
      if (e) throw toolError(`scopes: ${id}.${e}`);
    }
    const chans = ['ch1', 'ch2'].map((k) => {
      const name = v[k] !== undefined ? v[k] : saved[k] ?? null;
      if (name == null) return null;
      const c = all.find((x) => x.name === String(name));
      if (!c) throw toolError(`scopes: ${id}.${k}: its design has no one-bit signal '${name}' (a signal or a vector's bit by its name from the top: ${all.slice(0, 8).map((x) => x.name).join(', ')}${all.length > 8 ? '…' : ''})`);
      const path = c.s.path || c.s.name;
      return { name: c.name, bit: c.bit, sig: { path, net: path.startsWith(pre) ? path.slice(pre.length) : c.s.name, w: c.s.t?.w ?? 1 } };
    });
    if (!chans.some(Boolean)) throw toolError(`scopes: ${id}: no channel (ch1, ch2: a one-bit signal of its design, or the project's)`);
    const given = Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'ch1' && k !== 'ch2').map(([k, x]) => [k, scopeValue(k, x)]));
    out[id] = { chans, settings: scopeSettings({ ...EMU_SCOPE, ...saved, ...given }) };
  }
  return { fpga: out, rest: Object.keys(rest).length ? rest : null, ids };
}

// the signals a scope's channels record (each once)
const sigsOf = (s) => [...new Map(s.chans.filter(Boolean).map((c) => [c.sig.path, c.sig])).values()];

/** Each FPGA scope's channels recorded from now on (the run's start). */
export function startFpgaScopes(sim, scopes) {
  for (const [id, s] of Object.entries(scopes)) scopeWaves(sim, id, sigsOf(s), sim.now ?? 0);
}

/**
 * Each FPGA scope's screen at the run's end (`now`, ps): { id: { settings, ch1, ch2 ({ signal, m } | null: its measurements,
 * null where nothing was measured) } }, and its line: "<id>'s oscilloscope: CH1 <signal> f …, T …, D …, Vpp …, Vavg …;
 * CH2 …." (a channel off said, one not recorded: "not recorded").
 */
export function fpgaScopeResults(sim, scopes, now) {
  const data = {}, lines = [];
  for (const [id, s] of Object.entries(scopes)) {
    const sigs = sigsOf(s), waves = scopeWaves(sim, id, sigs, 0);
    const traces = s.chans.map((c) => { if (!c) return null; const w = waves[sigs.findIndex((x) => x.path === c.sig.path)]; return w ? waveTrace(w, 0, EMU_VOLTS, c.bit) : null; });
    const sc = scopeScreen(traces, s.settings, now * 1e-12);
    const ch = s.chans.map((c, k) => (c ? { signal: c.name, m: traces[k] && sc.ch[k].on ? sc.m[k] : null } : null));
    data[id] = { settings: s.settings, ch1: ch[0], ch2: ch[1] };
    const said = ch.map((c, k) => {
      if (!c) return null;
      if (!s.settings[`on${k + 1}`]) return `CH${k + 1} ${c.signal} off`;
      if (!traces[k]) return `CH${k + 1} ${c.signal} not recorded`;
      if (!c.m) return `CH${k + 1} ${c.signal} nothing measured`;
      const t = measureText(c.m);
      return `CH${k + 1} ${c.signal} f ${t.frequency}, T ${t.period}, D ${t.duty}, Vpp ${t.vpp}, Vavg ${t.mean}`;
    }).filter(Boolean);
    lines.push(`${id}'s oscilloscope: ${said.join('; ')}${sc.waiting ? ' (waiting for its trigger)' : ''}.`);
  }
  return { data, lines };
}
