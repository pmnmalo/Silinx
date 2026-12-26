// The warning of a DCM whose CLKIN comes from a pad through general routing (#11219): read from the routed design alone, on three routes
// that nextpnr gave the same design on the XC3S100E, and on the pads of every DCM of the boards' devices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseXdl } from '../src/xdl.js';
import { loadDeviceCache } from '../src/fpga/device-node.js';
import { deviceSites } from '../src/fpga/device-sites.js';
import { checkRouting } from '../src/fpga/route-check.js';
import { DCM_PAD, dcmClockWarnings } from '../src/fpga/clock-reach.js';

const routed = ({ pad, dcm = 'DCM_X0Y1', name = 'u_dcm', type = 'IOB', part = 'xc3s100ecp132-4', pips = '' }) => parseXdl(`design "top" ${part} v3.2 ;
inst "clk" "${type}",placed T ${pad}  , cfg "" ;
inst "${name}" "DCM",placed T ${dcm}  , cfg "" ;
net "clkin" ,
  outpin "clk" I ,
  inpin "${name}" CLKIN ,
${pips}  ;
`);
const dev = loadDeviceCache('xc3s100ecp132-4');
const PIN = '  pip DCM_TR_CENTER_X9Y22 DCM_CLKIN -> DCM_CLKIN_PINWIRE ,\n';
const ROUTES = {
  dedicated: `${PIN}  pip DCM_TR_CENTER_X9Y22 DCM_DLL_CLKPAD0 -> DCM_CLKIN ,
  pip CLKT_X8Y23 CLKT_CKI2 -> CLKT_DLL_CLKPAD2 ,
  pip TIOIS_X9Y23 I0_PINWIRE -> IOIS_IBUF0 ,\n`,
  doubles: `${PIN}  pip DCM_TR_CENTER_X9Y22 E2MID3 -> DCM_CLKIN ,
  pip DCMAUX_TL_CENTER_X8Y22 S2MID3 -> E2BEG3 ,
  pip TIBUFS_X8Y23 IOIS_Y0 -> S2BEG3 ,
  pip TIBUFS_X8Y23 I0_PINWIRE -> IOIS_Y0 ,\n`,
  'a hex line turned at the edge': `${PIN}  pip DCM_TR_CENTER_X9Y22 S6B4 -> DCM_CLKIN ,
  pip TTERM4CLK_X9Y23 TBTERM_N6BEG4 -> TBTERM_S6A4 ,
  pip TIOIS_X9Y23 OMUX_E7 -> N6BEG4 ,
  pip TIBUFS_X8Y23 IOIS_Y0 -> OMUX7 ,
  pip TIBUFS_X8Y23 I0_PINWIRE -> IOIS_Y0 ,\n`,
};
const text = (name, pad = 'B8', pads = 'B9, A9, A10, C9') => `DCM ${name}: its CLKIN comes from the pad ${pad} through general routing: only ${pads} reach its CLKIN on a dedicated path.`;

test('a clock on a dedicated path: nothing; by doubles, or by a hex line turned at the edge of the die: said, with the pads that have one', () => {
  for (const [way, pips] of Object.entries(ROUTES)) {
    const d = routed({ pad: way === 'dedicated' ? 'B9' : 'B8', pips });
    assert.deepEqual(checkRouting(d, dev).problems, [], way);
    assert.deepEqual(dcmClockWarnings(d, dev), way === 'dedicated' ? [] : [text('u_dcm')], way);
  }
});

test('a DCM that the placer has said already is not said again, by its name in the netlist too; another one is', () => {
  const d = routed({ pad: 'B8', name: 'u_clk_u_dcm' });
  for (const name of ['u_clk_u_dcm', 'u_clk.u_dcm']) assert.deepEqual(dcmClockWarnings(d, dev, ['Info: placed', `Warning: ${text(name)}`]), [], name);
  assert.deepEqual(dcmClockWarnings(d, dev, [`Warning: ${text('u_dcm')}`, "Warning: Max frequency for clock 'clk'"]), [text('u_clk_u_dcm')]);
});

test('a pad of a differential pair, an input-only one: said; a CLKIN from a global buffer, a pad on another pin of the DCM: not', () => {
  for (const type of ['IBUF', 'DIFFM', 'DIFFSI']) assert.deepEqual(dcmClockWarnings(routed({ pad: 'B8', type }), dev), [text('u_dcm')], type);
  const other = (o, i) => parseXdl(`design "top" xc3s100ecp132-4 v3.2 ;\ninst "b" "${o === 'O' ? 'BUFGMUX' : 'IOB'}",placed T ${o === 'O' ? 'BUFGMUX_X1Y10' : 'B8'}  , cfg "" ;
inst "d" "DCM",placed T DCM_X0Y1  , cfg "" ;\nnet "n" ,\n  outpin "b" ${o} ,\n  inpin "d" ${i} ,\n  ;\n`);
  assert.deepEqual(dcmClockWarnings(other('O', 'CLKIN'), dev), []);
  assert.deepEqual(dcmClockWarnings(other('I', 'RST'), dev), []);
});

for (const part of ['xc3s100ecp132-4', 'xc3s250ecp132-4', 'xc3s500efg320-4', 'xc3s1200efg320-4', 'xc3s1600efg320-4']) {
  test(`${part}: each DCM has four pads with a dedicated path, ISE's one of them, none of them said`, () => {
    const device = loadDeviceCache(part), { pads, dcms } = deviceSites(device), ise = DCM_PAD[/^xc3s\d+e/.exec(part)[0]];
    assert.deepEqual(dcms.map(d => d.name).sort(), Object.keys(ise).sort());
    for (const { name: dcm } of dcms) {
      const said = pad => dcmClockWarnings(routed({ pad, dcm, part }), device);
      const pad = [...pads.keys()].find(p => said(p).length), four = /only (.*) reach /.exec(said(pad)[0])[1].split(', ');
      assert.deepEqual(said(pad), [text('u_dcm', pad, four.join(', '))]);
      assert.equal(four.length, 4, dcm);
      assert.ok(four.includes(ise[dcm]), dcm);
      for (const p of four) assert.deepEqual(said(p), [], `${dcm} ${p}`);
    }
  });
}
