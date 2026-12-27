// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Identify in the browser edition (#8232, phase 3; the local server's: server/board-identify.js). A device's candidates
// are the boards of its kind this browser may use over WebUSB (the ones the user gave it, navigator.usb.getDevices(),
// numbered in that order; Identify's Add a Board… asks the browser's chooser for another), each with its serial number
// and its sign. A candidate signals as on the local server: an FPGA board loaded with Silinx's identifying design
// (core/identify-design.js identifyProject, built once a session by the Silinx toolchain in this browser, its SRAM only,
// over its board's USB: core/usb-program.js), an STM32 board's LED blinked through its ST-Link (core/stlink.js, the
// part halted, core/identify-mcu.js's register writes, its program reset and run again). An Arduino's port gives no
// serial number to Web Serial, so its boards cannot be stored: refused, said; an MSP430 LaunchPad's eZ-FET is not
// reached from a browser, nor a PIC24 board's PKOB4, whose protocol is Microchip's own, undocumented (#8492): refused, said.
// Loaded at Identify's first use (web/js/api-local.js: the start-up's budget, #5093).
import { benchFileOf, mcuBoard } from '../../core/bench-doc.js';
import { projectBenchModel } from '../../core/project-bench-model.js';
import { nodeUsbIds, withSerials, deviceText } from '../../core/bench-usb.js';
import { NODE_FIELDS } from '../../core/bench-node.js';
import { nodeBoard } from '../../core/bench-fpga-project.js';
import { findBoard, resolveBoard } from '../../core/devices.js';
import { isTrusted, untrustedMessage } from '../../core/trust.js';
import { identifyProject, identifyRefusal, identifySign } from '../../core/identify-design.js';
import { mcuIdentifyHow, mcuIdentifyRefusal, mcuIdentifySign, stm32IdentifyOps, runStm32Ops } from '../../core/identify-mcu.js';
import { usbTarget, programUsb, usbSerial } from '../../core/usb-program.js';
import { STLINK_FILTERS, openStLink } from '../../core/stlink.js';
import { haltAtReset, runAfterReset } from '../../core/stm32-program.js';
import { noWebUsb, usbError } from '../../core/webusb-support.js';

const CIRCUIT = /\.circ\.json$/i;
// (a PIC24 board's PKOB4: its protocol is Microchip's own, not published, so no browser reaches it, #8492)
const PKOB4_BROWSER = 'the browser edition reaches no PKOB4 (its protocol is Microchip\'s own): identify its boards from the local server, with MPLAB IPE';
const hex4 = v => Number(v).toString(16).padStart(4, '0');
// a WebUSB device as the USB listing gives one ({ vendor, product, serial, name }: core/bench-usb.js's)
// (its serial number its USB descriptor's, or a Digilent Adept's own, read from its EEPROM, #8482)
const listed = async d => ({ vendor: hex4(d.vendorId), product: hex4(d.productId), serial: await usbSerial(d), name: d.productName || null });
const fitsFilters = filters => d => filters.some(f => f.vendorId === d.vendorId && (f.productId == null || f.productId === d.productId));
// a candidate's serial number as its lines say it (a board with none still signals: the browser holds its device itself)
const said = c => (c.device.serial ? ` (serial ${c.device.serial})` : '');
// (the identifying bitstreams built in this session: board, part, package and candidate -> its bytes)
const built = new Map();

/**
 * The browser edition's Identify: `load(name)` a project ({ json, files }), `serials(name)` this browser's boards of its
 * devices ({ serials, ask }), `job(kind, run(push))` a job of its own ({ job }), `run` the Silinx toolchain's flow (runBrowserFlow),
 * `resources(device)` its part's; `usb` and `sleep` the browser's (a test's).
 */
export function localIdentify({ load, serials, job, run, resources = () => null, usb = () => globalThis.navigator?.usb, sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
  // the project's System, this browser's serial numbers in it, and its device `id`
  async function systemNode(name, id) {
    const p = await load(name);
    if (!isTrusted(p.json)) throw new Error(untrustedMessage(name, 'programming the boards', p.json));
    const paths = Object.keys(p.files), doc = benchFileOf(paths);
    const texts = Object.fromEntries(paths.filter(f => (f === doc || CIRCUIT.test(f)) && !f.startsWith('build/') && typeof p.files[f] === 'string').map(f => [f, p.files[f]]));
    const r = projectBenchModel(p.json, { files: paths, texts });
    if (r.error || !r.model) throw new Error(r.error || `the project '${name}' has no device on its bench`);
    const model = await serials(name).then(b => withSerials(r.model, b.serials, b.ask));
    const nodes = model.nodes.filter(n => NODE_FIELDS[n.kind]?.includes('usb'));
    const n = nodes.find(x => x.id === id);
    if (!n) throw new Error(`no device '${id}' with a board in the project '${name}' (${nodes.map(x => x.id).join(', ') || 'none'})`);
    return { model, n };
  }

  // how the node `n` signals from this browser: { how, refused, filters (its boards' WebUSB filters), resolved }
  function wayOf(n) {
    const missing = usb() ? null : noWebUsb();
    if (!mcuBoard(n.board)) {
      const resolved = resolveBoard(n.board, { variant: n.variant, part: nodeBoard(n)?.device?.part });
      const t = usbTarget({ board: findBoard(n.board), device: resolved.device, op: 'program' });
      const refused = identifyRefusal(resolved) || missing || (t ? null : `this browser does not drive the ${resolved.board.name}'s USB: identify its boards from the local server`);
      return { how: 'fpga', refused, filters: t?.filters || [], resolved };
    }
    const how = mcuIdentifyHow(n.board);
    if (how === 'openocd') {
      const ids = nodeUsbIds(n);
      return { how: 'stlink', refused: missing, filters: STLINK_FILTERS.filter(f => ids.some(i => i.vendor === hex4(f.vendorId) && (!i.product || i.product === hex4(f.productId)))) };
    }
    const b = mcuBoard(n.board);
    if (how === 'ipecmd') return { how: null, refused: PKOB4_BROWSER, filters: [] };
    if (how === 'reset') return { how: null, refused: `Web Serial gives no serial number of an ${b.name}'s port: in this browser its board is chosen by its port at each Program; identify its boards from the local server`, filters: [] };
    return { how: null, refused: mcuIdentifyRefusal(n.board), filters: [] };
  }

  // the candidates, with the browser's USB devices themselves
  async function candidatesOf(name, node) {
    const { model, n } = await systemNode(name, node);
    const w = wayOf(n);
    const devices = w.filters.length && usb() ? (await usb().getDevices()).filter(fitsFilters(w.filters)) : [];
    const of = s => (s ? model.nodes.find(m => m.usb?.serial === s)?.id ?? null : null);
    const sign = i => (w.refused ? null : w.resolved ? identifySign(w.resolved, i) : mcuIdentifySign(n.board, i));
    const candidates = await Promise.all(devices.map(async (d, i) => {
      const dev = await listed(d);
      return { number: i + 1, device: dev, text: deviceText(dev), of: of(dev.serial), sign: sign(i + 1), usb: d };
    }));
    const board = nodeBoard(n)?.name || mcuBoard(n.board)?.name || n.board;
    return { n, w, out: { node: n.id, board, serial: n.usb?.serial ?? null, how: w.how, refused: w.refused, add: w.refused ? null : w.filters, candidates } };
  }

  // the identifying bitstream of candidate `number` on the board `resolved`: built once a session in this browser
  async function bitstream(resolved, number, push) {
    const dev = resolved.device, key = `${resolved.board.id}-${dev.part}${dev.package}-${number}`;
    if (built.has(key)) { push(`Identify: Silinx's identifying design for the ${resolved.board.name}, candidate ${number}, built before (this session).`); return built.get(key); }
    const d = identifyProject(resolved, number);
    if (d.error) throw new Error(d.error);
    push(`Identify: building Silinx's identifying design for the ${resolved.board.name}, candidate ${number} (${d.sign}), with the Silinx toolchain.`);
    let bit = null;
    const res = await run({ project: d.project, files: d.files, steps: ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'], resources: resources(dev), onLine: push,
      onWrite: (path, data) => { if (/\.bit$/i.test(path)) bit = data; } });
    if (!res.ok || !bit) throw new Error(`the Silinx toolchain made no bitstream of the identifying design${res.error ? `: ${res.error}` : ''}`);
    built.set(key, bit);
    return bit;
  }

  return {
    /** The candidates of the device `node` (GET /projects/:p/identify's shape; `add`: the WebUSB filters of Add a Board…). */
    identifyCandidates: async (name, node) => {
      const { out } = await candidatesOf(name, node);
      return { ...out, candidates: out.candidates.map(({ usb: _, ...c }) => c) };
    },
    /** The job making candidate `number` of the device `node` signal. */
    identify: (name, node, number) => job('identify', async push => {
      const { n, w, out } = await candidatesOf(name, node);
      if (w.refused) throw new Error(`${node}: ${w.refused}`);
      const cand = out.candidates.find(x => x.number === number);
      if (!cand) throw new Error(`${node}: no ${out.board} numbered ${number} in this browser (${out.candidates.map(x => `${x.number}: ${x.text}`).join('; ') || 'none: Add a Board…'})`);
      push(`Identify ${node}: candidate ${cand.number}, ${cand.text}: ${cand.sign}.`);
      if (w.how === 'fpga') {
        const data = await bitstream(w.resolved, cand.number, push);
        await programUsb({ board: findBoard(n.board), device: w.resolved.device, file: 'identify.bit', data, getUsb: async () => cand.usb, log: push });
        push(`Identify ${node}: candidate ${cand.number}${said(cand)} shows ${cand.sign}; its FPGA holds Silinx's identifying design until it is programmed again.`);
      } else {
        let link;
        try { link = await openStLink(cand.usb); } catch (e) { throw new Error(usbError(e)); }
        try {
          await link.enterSwd();
          await haltAtReset(link);
          await runStm32Ops(link, stm32IdentifyOps(n.board, cand.number), sleep);
          await runAfterReset(link);
        } finally { await cand.usb.close?.().catch(() => {}); }
        push(`Identify ${node}: candidate ${cand.number}${said(cand)} shows ${cand.sign}.`);
      }
      return { node, number: cand.number, serial: cand.device.serial, sign: cand.sign };
    }),
  };
}
