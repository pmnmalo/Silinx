// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System made from its bench alone (#6431, the bench-only design, roadmap #6313's phase 4): the bench is the project's
// one document. A board part is a node (its label the node's id and its folder, core/system-circuit.js boardNodeId), its
// node's settings its part's properties: an FPGA's top module, variant, constraints (and pins), a Zynq's PS program,
// clocks and register map; a microcontroller's firmware, runtime and language; each node's interfaces. A Terminal part
// is a terminal node, an MQTT broker part a broker node, its `links` the MQTT links of the boards it joins (a network: no
// cable). The bench itself is a circuit node, its folder's name its id. Its cables are the links (core/circuit-cables.js).
// benchSystem derives the System (core/system-doc.js's model) from the bench; benchFromSystem migrates a System document
// onto its bench, its nodes' settings onto their parts. Isomorphic module.
/** The System made from its bench, a part's node (core/system-doc.js's, #6440, #6433: the page's start-up). */
export { NODE_PROPS, INSTRUMENT_PARTS, partNodeKind, partNodeProps, isNodePart, benchNodeId, benchSystem, benchFromSystem } from './system-doc.js';
