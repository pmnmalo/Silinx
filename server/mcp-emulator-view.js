// Try it's Watch and oscilloscope as a project keeps them (#6812, core/emulator-view.js): set_process_properties'
// `emulator`, as Try it's side panel sets them (web/js/bench-emu-look.js, emulator-scope.js) (its Watch's signals, its scope's channels and settings), for a
// module (the top by default); Try it restores them when it opens, a name no longer in the design said in its
// console.
import * as P from './projects.js';
import { toolError } from './mcp-util.js';
import { emulatorViewError, emulatorViewOf, withEmulatorView } from '../core/emulator-view.js';
import { scopeSettings } from '../core/circuit-scope.js';
import { formatSi } from '../core/circuit-analog-parts.js';

/** set_process_properties' `emulator`: { module?, watch?, scope? } saved; what it is now said. */
export async function emulatorProperties(name, pj, emulator, others) {
  if (Object.values(others).some(v => v !== undefined)) throw toolError('emulator: given alone');
  if (emulator == null || typeof emulator !== 'object' || Array.isArray(emulator)) throw toolError('emulator: an object { module, watch, scope }');
  const { module = pj.top, ...view } = emulator;
  if (typeof module !== 'string' || !module) throw toolError('emulator: module: the module Try it runs (the project has no top module)');
  const e = emulatorViewError(view);
  if (e) throw toolError(`emulator: ${e}`);
  const next = await P.updateProject(name, cur => withEmulatorView(cur, module, view));
  const v = emulatorViewOf(next, module), st = scopeSettings(v.scope);
  const scope = { ch1: v.scope?.ch1 ?? null, ch2: v.scope?.ch2 ?? null, ...st };
  const text = `${name}: Try it on ${module}: Watch ${v.watch?.length ? v.watch.join(', ') : 'empty'}; oscilloscope CH1 ${scope.ch1 ?? 'none'}, CH2 ${scope.ch2 ?? 'none'}, `
    + `${formatSi(st.tdiv, 's')}/div, ${[1, 2].map((k) => `CH${k} ${st[`on${k}`] ? formatSi(k === 1 ? st.vdiv : st.vdiv2, 'V') + '/div' : 'off'}`).join(', ')}, trigger CH${st.source} ${st.edge === 'fall' ? 'falling' : 'rising'} at ${formatSi(st.level, 'V')}, ${st.mode}.`;
  return { text, data: { project: name, module, watch: v.watch ?? [], scope } };
}
