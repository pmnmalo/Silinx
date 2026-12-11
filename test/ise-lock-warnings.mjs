// The warnings ISE 14.7's own project flow gave on the lock example (#6622) while its sync was a circuit (lock-fpga's
// till #8042, a schematic since; the circuit lock-circuit's, its sync.vhd the same): its 74175 with its Q̅ outputs
// open, as on a breadboard, which XST of the Spartan-3E reports (Xst:753; that of the Spartan-6, none). Silinx's ISE
// flow leaves them out (core/circuit-xst.js, #4020), ISE's project flow on the exported .xise does not. Shared by
// test/ise/xise-interop.test.js and test/circuit-xst.test.js (that Silinx's flow leaves out each of them).

/** On the Spartan-3E: XST's; srcDir, the folder ISE read sync.vhd from ('/work/src'); line, its chip's instance. */
export const lockS3eProjectFlowWarnings = (srcDir, line = 160) => ['q1_n', 'q2_n', 'q3_n', 'q4_n']
  .map(port => `WARNING:Xst:753 - "${srcDir}/sync.vhd" line ${line}: Unconnected output port '${port}' of component 'sync_sn74ls175'.`);
