// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A lone FPGA's netlist models in its Try it (#8118), as a bench's FPGA's (web/js/bench-emu-open.js modelNetlists): its model
// its Try it Properties' (core/bench-models.js), its netlist its project's own build's (build/reports.json's simModels), made
// by the project's flow when it is not made yet, made again when it is out of date (its process's mark, or its stage's).
import { S, app } from './app.js';
import { api } from './api.js';
import { procState } from './state-proc.js';
import { simModelsOf } from './tool-descriptors.js';
import { ownModelFile, ownModelOf, ownRunModels, ownTrySystem } from '/core/bench-models.js';

// (the models the project's tool makes: none of Vivado's, a MachXO's…)
const made = () => simModelsOf(app.projectTool());

/** The open project's lone FPGA's System for its Try it Properties, or null. */
export const ownSystemHere = () => ownTrySystem(S.project, made());
/** The model its Try it runs on when none is asked for. */
export const ownModelHere = () => ownModelOf(S.project, made());
/** The models of its run on its bench's System `sys` ({ id: model }), on `model` when one is asked for. */
export const ownModelsOn = (sys, model = null) => ownRunModels(S.project, made(), sys, model);

const STAGE = { postsynth: 'synth', posttrans: 'translate', postmap: 'map', postpar: 'par' };

/** The project's own build of the model `m`, as modelNetlists reads a node's: { file() (its netlist's path, null: not made),
 *  stale() (older than the sources), make() (its flow run; whether it ended well) }. */
export const ownBuild = (m) => ({
  async file() {
    const rep = await api.reports(S.project.name).catch(() => null);
    return rep?.top === S.project.top ? ownModelFile(rep, m) : null;
  },
  stale: () => [m, STAGE[m]].some((id) => procState.status[id] === 'stale'),
  make: async () => (await import('./implement.js')).generateSimModel(S.project.top, m),
});
