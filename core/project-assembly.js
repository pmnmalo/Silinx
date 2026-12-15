// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project's assemblies (#6313, the assembly model's phase 1, #6314): what the project builds, a bench where its devices
// sit. Read from the files as they are: a node of the project's System with a circuit (core/bench-circuit.js, #5215; a
// processor board's shield, #5898) whose circuit holds board parts is an assembly, its devices the nodes those parts name
// (a board labelled `uno` the node uno; no label, its id, as core/bench-circuit.js boardNodeId) when the node is on that
// board. The Design pane draws each one as the row its devices sit under (web/js/design-bench.js), and the MCP's
// project_info says them (`assemblies`). Isomorphic module (browser + Node), light: the page's start-up loads it.
import { mcuBoard, BENCH_PATH } from './bench-doc.js';

// the board a circuit's part is (core/circuit-boards.js BOARD_PARTS: a microcontroller's board its board's id, an FPGA
// board `fpga-<board>`), or null
const partBoard = type => (mcuBoard(type) ? type : /^fpga-(.+)$/.exec(String(type ?? ''))?.[1] ?? null);
// a node's circuit, its .circ.json among its files (core/project-device-info.js's)
const circuitOf = n => n.files?.find(f => /\.circ\.json$/i.test(f)) ?? null;

/**
 * The assemblies of a project's nodes (core/project-device-info.js's): [{ node (the circuit's node's id), circuit (its path),
 * devices (the ids of the nodes its board parts name, each on that part's board, in the circuit's order) }]. `texts` the
 * project's texts (its circuits' at least). A circuit that cannot be read, or holds no board naming such a node, is no
 * assembly; a device sits in one assembly, the first that holds it. `board`: a single device project's processor board, its
 * bench at its root holding no board no assembly. A bench holding that board alone (no other part, no wire: a new single
 * device project's, an Explorer 16/32's example's) is its assembly too, the project's top (#8555: before, none till Add Bench,
 * #6477, and the Explorer 16/32, which has no Add Bench, never had its bench as its top); Add Bench completes it (#6539).
 */
export function projectAssemblies(nodes = [], texts = {}, { board = null } = {}) {
  const placed = new Set(), out = [];
  for (const n of nodes) {
    const circuit = circuitOf(n);
    if (!circuit) continue;
    let m = null;
    try { m = JSON.parse(texts[circuit] ?? ''); } catch { continue; }
    const on = [];
    for (const p of Array.isArray(m?.parts) ? m.parts : []) {
      const board = partBoard(p?.type), id = board ? String(p.label || p.id) : null;
      const d = id ? nodes.find(x => x.id === id && x !== n && x.board === board) : null;
      if (d && !placed.has(id) && !on.includes(id)) on.push(id);
    }
    // (a multi-device project's bench at its root holding no board yet, #7547: its assembly still, the Design pane's top as
    // once it holds one)
    if (!on.length && (board || circuit !== BENCH_PATH || !Array.isArray(m?.parts))) continue;
    on.forEach(id => placed.add(id));
    out.push({ node: n.id, circuit, devices: on });
  }
  return out;
}
