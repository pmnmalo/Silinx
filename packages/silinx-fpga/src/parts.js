// silinx-fpga's light entry (#1678): the parts, their families and resources, the constraints (UCF), the flow's
// steps by name and the placed and routed design's format (XDL), without the toolchain behind them, for an
// interface that shows a design and its board (Silinx's pages) and loads the toolchain only when it runs.
// ./index.js gives all of it too.

// the parts: their families and resources
export { FAMILY_INFO, familyOfPart, deviceFamily, isIseFamily, openOnlyDevice, experimentalDevice, vivadoDevice, quartusDevice, openFlowDevice, openFamilyOf, noOpenFlowMessage, noFlowMessage, deviceLabel, constraintsFormatOf, constraintsExtOf, bitstreamExtOf, familyName, familyFromXise, splitBitPart } from './family.js';
export { resourcesOf, resourceCount, resourceOfPrimitive } from './resources.js';
export { usedOfReport, primitiveInstances, deviceChangeIssues } from './resource-check.js';

// the constraints
export { boardConstraintsText } from './board-constraints.js';
export { givesStandards, standardOnPin, withStandards } from './pin-standards.js';
export { UCF, readConstraints } from './constraints.js';
export { parseUcf, generateUcf, checkUcf, bitName, boardAutoAssign, atLevelOf, periodNs, ucfPattern, ucfSyntaxError, xilinxPinError, statementsAt, ucfPlacesPins, backAnnotateUcf, locsNotOnBoard } from './ucf.js';

export { CONSTRAINTS_FORMATS, CONSTRAINTS_EXTS, CONSTRAINTS_ALT, constraintsFormat } from './constraints-formats.js';
export { PCF } from './pcf.js';
export { LPF } from './lpf.js';
export { CST } from './cst.js';
export { CCF } from './ccf.js';
export { XDC, readXdc, writeXdc, commandsAt } from './xdc.js';
export { QSF, readQsf, writeQsf, writeSdc } from './qsf.js';
export { PDC } from './pdc.js';

// the flow's steps
export { OPEN_STEPS, OPEN_CHAIN, XILINX_STEPS, orderOpenSteps, orderSteps, engineOf, s6MapOf, xc7SeedsOf, maximumOf } from './open-steps.js';
// (the open back ends' parts and steps, their data alone: the page's family profiles, core/family-profile.js, #5093)
export { ICE40_PARTS, ICE40_STEPS, ECP5_PARTS, ECP5_STEPS, GOWIN_DEVICES, GOWIN_PARTS, GOWIN_STEPS, GATEMATE_PARTS, GATEMATE_STEPS, MACHXO2_PARTS, MACHXO3_PARTS, MACHXO2_STEPS, CROSSLINKNX_PARTS, CERTUSNX_PARTS, NEXUS_SPEEDS, NEXUS_STEPS, MISTRAL_PARTS, MISTRAL_STEPS, XC7_STEPS } from './open-flow-steps.js';
export { boardPllClocks } from './cyclone5-pll-pins.js';   // (the Clocking Wizard's Cyclone V PLL, #9614)
export { scriptTopError, tellRecursion } from './top-name.js';

// the placed and routed design (XDL), and a device's report (XDLRC)
export { parseXdl, parseXdlrc, writeXdl, lutTable, fpgaModel, deviceGrid, MODEL_VERSION } from './xdl.js';
