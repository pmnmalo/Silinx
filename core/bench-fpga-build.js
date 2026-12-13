// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The FPGA devices of a project's bench as their build reads them (#5446, #7984): the project's System (its bench) and
// its FPGA nodes, each with its pins (its constraints file's, #5581) and its language resolved as the Design pane's (an
// FPGA of none of its own the project's, #7629, #7718); one rule for the local server (server/bench-implement.js) and
// the browser edition (web/js/api-local-device.js), each reading the project's files its own way.
//
//   const m = benchFpgaModel(pj, name, { files, texts });                       // { model } or { error }
//   const nodes = benchFpgaNodes(pj, m.model, { files, texts, constraints });  // its FPGA nodes, ready to build
//
// Isomorphic ES module, no DOM.
import { projectBenchModel } from './project-bench-model.js';
import { projectDeviceInfo } from './project-device-info.js';
import { constraintsPaths, withNodePins } from './bench-constraints.js';

/** The System of the project `pj` (named `name`; `files` its paths, `texts` its bench's and circuits' texts): { model },
 *  or { error } when it does not read or its top is no System (an FPGA project's own flow). */
export function benchFpgaModel(pj, name, { files = [], texts = {} } = {}) {
  const r = projectBenchModel(pj, { files, texts });
  if (r.error) return { error: `${r.system}: ${r.error}` };
  if (!r.model || r.implicit) return { error: `the project '${name}' has no device on its bench: implement its FPGA` };
  return { model: r.model };
}

/** The constraints files the FPGA nodes of `model` read (those among the project's paths `files`): what `constraints` of
 *  benchFpgaNodes holds, their texts. */
export const benchConstraintsPaths = (model, files = []) => constraintsPaths(model).filter((f) => files.includes(f));

/** The FPGA nodes of the System `model` of the project `pj`, as they are built: their pins their constraints files'
 *  (`constraints`: { path: text }), their language the Design pane's. */
export function benchFpgaNodes(pj, model, { files = [], texts = {}, constraints = {} } = {}) {
  const pinned = withNodePins(model, constraints).system;
  const shown = new Map(projectDeviceInfo(pj, { files, texts }).nodes.map((n) => [n.id, n]));
  const resolved = (n) => {
    const x = shown.get(n.id);
    if (!x) return n;
    const { vhdlStandard, verilogStandard, ...rest } = n;   // eslint-disable-line no-unused-vars
    return { ...rest, lang: x.lang, ...(x.vhdlStandard ? { vhdlStandard: x.vhdlStandard } : {}), ...(x.verilogStandard ? { verilogStandard: x.verilogStandard } : {}) };
  };
  return pinned.nodes.filter((n) => n.kind === 'fpga').map(resolved);
}
