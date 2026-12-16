// A test bench's Simulation Properties (#8695: the Simulation tab's menus, web/js/tasks-sim-tree.js): the run's random seed, $random's and $urandom's with no seed
// variable of their own (none: the simulator's own, the same run after run), kept in the project's Simulation Properties
// (core/bench-alone.js, silinx.json's system.simulate.seed) as the MCP's set_process_properties simulation.seed keeps it.
import { h, dialog } from './ui.js';
import { field } from './wizards.js';
import { S } from './app.js';
import { saveProjectJson } from './design.js';
import { logError, uiLog } from './console.js';
import { simulateSettingsOf, withSimulateSettings, SEED_MAX } from '/core/bench-alone.js';

export async function simProperties() {
  const pj0 = S.project;
  if (!pj0) return;
  const now = simulateSettingsOf(pj0, { nodes: [] }).seed;
  const seed = h('input', { type: 'text', class: 'sim-seed', value: now ?? '', placeholder: '(none)', style: { width: '120px' } });
  const newSeed = h('button', { class: 'btn', onclick: () => { seed.value = String(1 + Math.floor(Math.random() * SEED_MAX)); } }, 'New Seed');
  const r = await dialog({
    title: 'Simulation Properties', width: 480,
    body: h('div', { class: 'form-grid' }, ...field('Random seed:', h('span', {}, seed, ' ', newSeed)),
      h('div', { style: { gridColumn: '1 / 3', color: 'var(--grey-3)' } }, '$random and $urandom draw from it; empty: none.')),
  });
  if (!r) return;
  const text = seed.value.trim(), value = text === '' ? null : /^\d+$/.test(text) ? Number(text) : NaN;
  if (S.project?.name !== pj0.name) return;
  const next = withSimulateSettings(S.project, { nodes: [] }, { seed: value });
  if (next.error) return logError(`Simulation Properties: ${next.error}`);
  S.project = next;
  await saveProjectJson();
  uiLog(value ? `Simulation Properties: random seed ${value}.` : 'Simulation Properties: no random seed.', 'ok');
}
