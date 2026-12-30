// A System's nodes programmed on their boards, from the interface (#5489's part 3, #5447): the System row's Program All
// and a node's Program Device. The steps first (GET /projects/:p/program-plan: each node's board matched by its USB id);
// a node whose board is missing or not told apart from another asks which connected board it is (why, in the console
// with the job's plan), the user's choice an
// override of the match (Skip: not programmed); then the local server's job (POST /projects/:p/program-system,
// server/bench-program.js), its lines in the console as a run of their own. An Arduino node is loaded over Web Serial
// in the browser (#5448, web/js/bench-serial-program.js): in the browser edition, and in the local server's Program
// Node when the user chooses Web Serial for its board, a MicroPython node's program over its raw REPL the same way (#8945,
// web/js/bench-repl-program.js); an STM32 board's through its ST-Link over WebUSB, or the Blue Pill's and the Black Pill's
// serial bootloader over Web Serial (#6647, web/js/bench-stm32-program.js), the way chosen in a dialog before its node
// (its click the browser's chooser's); an FPGA device over the board's USB (WebUSB), built first when it is not (#7984, web/js/bench-fpga-program.js). An
// MSP430 LaunchPad's eZ-FET is not reached from a browser (#6648): its .hex offered for UniFlash, in the browser edition
// and when the local server has neither mspdebug nor MSP430Flasher. A Raspberry Pi Pico's C program is
// downloaded as its .uf2, in both, for the user to copy to its RPI-RP2 drive (#9231).
import { S } from './app.js';
import { downloadBlob } from './download.js';
import { api, followJob } from './api.js';
import { appText, logError, startRun } from './console.js';
import { runState } from './state-run.js';
import { procState } from './state-proc.js';
import { dialog, h, downloadText } from './ui.js';
import { deviceText, boardKey, movedProgrammer, sameBoardText } from '/core/bench-usb.js';
import { mcuBoard } from '/core/bench-doc.js';
import { boardsOffered, programRefusal, summaryLines, uf2Path, uf2Lines, givenCount, ownProgramLines, runBoards } from '/core/bench-program.js';
import { shownSystem } from './design-bench.js';
import { hasWebSerial, programOverWebSerial } from './bench-serial-program.js';
import { isTrusted, untrustedMessage } from '/core/trust.js';

// a MicroPython step's entry for overWebSerial (its image and its sources, #8945), or none
const replEntry = s => (s.programmer === 'repl' ? { [s.id]: s } : {});
const cls = line => (/^ERROR/.test(line) ? 'err' : /^WARNING/.test(line) ? 'warn' : '');

const WAY_BUTTONS = { stlink: 'ST-Link (WebUSB)…', bootloader: 'its serial bootloader (Web Serial)…' };
// how an STM32 board's node `s` is programmed from this browser, the user's choice: 'stlink', 'bootloader' (a board with
// one), or null (skipped); its dialog's click the browser's chooser's (#6647)
async function chooseWay(s) {
  const { stm32Ways } = await import('./bench-stm32-program.js');
  const ways = stm32Ways(s.board);
  return dialog({
    title: 'Program the STM32 Board',
    body: h('div', {}, h('p', {}, `How to program ${s.id} from this browser:`),
      ...(ways.includes('bootloader') ? [h('p', {}, s.board === 'blackpill' ? 'Its serial bootloader: a USB-serial adapter on PA9 and PA10, its NRST button pressed while its BOOT0 button is held.'
        : 'Its serial bootloader: a USB-serial adapter on PA9 and PA10, its BOOT0 jumper at 1 and its reset pressed.')] : [])),
    buttons: [...ways.map((w, i) => ({ label: WAY_BUTTONS[w], value: w, primary: !i })), { label: 'Skip', value: null }],
  });
}

// an MSP430 LaunchPad's .hex (`s`: its step, { id, image }) offered to the user, to load it with TI's UniFlash (#6648)
async function offerHex(s) {
  // (a PIC24's for MPLAB IPE, #8492; an MSP430's for UniFlash, #6648)
  const pic = s.programmer === 'pickit';
  const yes = await dialog({ title: pic ? 'Program the PIC24 Board' : 'Program the MSP430 LaunchPad', body: h('p', {}, `${s.id}: download its ${s.image} to load it with ${pic ? 'MPLAB IPE' : 'UniFlash'}?`),
    buttons: [{ label: 'Download .hex', value: 'yes', primary: true }, { label: 'Cancel', value: null }] });
  if (yes) downloadText(s.image.split('/').pop(), await api.readFile(S.project.name, s.image));
}

// a Raspberry Pi Pico's .uf2 (`bytes`) of the node `id` downloaded as `name` (#9231), said by `log`
function giveUf2(id, name, bytes, log) {
  downloadBlob(name, new Blob([bytes], { type: 'application/octet-stream' }));
  log(`${id}: ${name} downloaded.`);
}

// the .uf2 of the node `id` made in the page from its .hex `image` (the browser edition's, #9231) and downloaded; throws why not
async function makeUf2Here(id, image, log) {
  const { rp2040HexUf2 } = await import('/core/rp2040-compile.js');
  const r = rp2040HexUf2(image, await api.readFile(S.project.name, image)), name = uf2Path(id, image).split('/').pop();
  if (r.error) throw new Error(r.error);
  for (const l of uf2Lines(id, name, r.blocks)) log(l);
  giveUf2(id, name, r.uf2, log);
  return name;
}

// the board of the step `s` picked by the user among `devices`: its serial number or port, WEB_SERIAL (an Arduino's, over
// Web Serial in the browser, `webSerial`), BROWSER (an STM32's, from this browser), STORED (its board stored on this
// computer by Identify or Use This Board, #8232: the plan's match takes it), or null (skipped)
const WEB_SERIAL = Symbol('Web Serial'), BROWSER = Symbol('this browser'), STORED = Symbol('stored');
// (`taken`: the keys of the boards other devices of the run have, #11752, not offered)
async function pickBoard(s, devices, webSerial = false, taken = new Set()) {
  // (its stored board not connected, one other of its kind there: never taken silently, #8232)
  // (its key: its serial number, or its port when it has none of its own, #8487)
  const other = s.stale && s.candidates?.length === 1 ? s.candidates[0] : null;
  const free = d => !taken.has(boardKey(d, devices));
  const same = other && (devices.find(d => ['vendor', 'product', 'serial', 'port'].every(k => d[k] === other[k])) ?? other), otherKey = same && boardKey(same, devices);
  if (otherKey && free(same)) {
    const v = await dialog({
      title: 'Use Another Board',
      body: h('div', {}, h('p', {}, `${s.id}: its board (serial ${s.stale}) is not connected; another of its kind is:`), h('p', { 'data-no-i18n': 'true' }, deviceText(other)),
        h('p', {}, 'Use it, and store it as its board on this computer?')),
      buttons: [{ label: 'Use This Board', value: 'use', primary: true }, { label: 'Identify…', value: 'identify' }, { label: 'Skip', value: null }],
    });
    if (v === 'use') { try { await api.rememberBoard(S.project.name, s.id, otherKey); return STORED; } catch (e) { logError(`${s.id}: ${e.message}`); return null; } }
    if (v === 'identify') return (await (await import('./board-identify-ui.js')).identifyBoard(s.id)) != null ? STORED : null;
    return null;
  }
  const keyed = boardsOffered(s, devices, taken);   // (those of its kind first, #11768)
  if (!keyed.length && !webSerial) return null;
  const sel = keyed.length ? h('select', { class: 'sys-pick-board' }, ...keyed.map(d => h('option', { value: boardKey(d, devices) }, deviceText(d)))) : null;
  const v = await dialog({
    title: 'Choose the Board',
    body: h('div', {}, h('p', {}, `The board to program ${s.id} on:`), sel || h('p', {}, 'No connected board was found by the local server.')),
    buttons: [...(sel ? [{ label: 'Program', value: 'pick', primary: true }] : []),
      // (several boards of its kind: which is which, #8232)
      ...(s.candidates?.length > 1 ? [{ label: 'Identify…', value: 'identify' }] : []), ...(webSerial ? [{ label: 'Web Serial…', value: 'web', primary: !sel }] : []),
      ...(s.programmer === 'stlink' ? [{ label: 'From This Browser…', value: 'browser', primary: !sel }] : []), { label: 'Skip', value: null }],
  });
  if (v === 'identify') return (await (await import('./board-identify-ui.js')).identifyBoard(s.id)) != null ? STORED : null;
  return v === 'web' ? WEB_SERIAL : v === 'browser' ? BROWSER : v ? sel.value : null;
}

// the nodes `ids` programmed from this browser, one after another, as a run of its own named `name` (`images`: each one's
// firmware; `refused`: { id: why } the others of the run, said first): an Arduino's over Web Serial, an STM32 board's the
// way the user chooses before it (#6647); whether all ended well
async function overWebSerial(name, ids, images, refused = {}, entries = {}) {
  const sys = shownSystem()?.system;
  procState.busy = true;
  const R = startRun({ process: name, source: 'impl' });
  try {
    const boards = runBoards();   // (a board one device's of the run, #11752)
    const done = [], failed = [], given = [], own = ownProgramLines([...ids, ...Object.keys(refused)]);
    const log = (l, c) => R.log(l, c ?? cls(l), own(l) ? { draw: appText } : {});   // (Silinx's own lines in the interface's language, #10298)
    // (each node's outcome, the summary's, #6651: core/bench-program.js summaryLines)
    const nodes = Object.entries(refused).map(([id, error]) => ({ id, status: 'refused', error }));
    // (each device's board stored by Identify, #8232: this browser's, else the project's own)
    const { serials: stored, ask = [] } = await api.boardSerials(S.project.name).catch(() => ({ serials: {} }));
    const serialOf = n => (n && Object.hasOwn(stored, n.id) ? stored[n.id] : ask.includes(n?.id) ? null : n?.usb?.serial ?? null);
    for (const [id, why] of Object.entries(refused)) log(`ERROR: ${id}: not programmed: ${why}`);
    // (one board stored for several of them, #11752: whose it is not known, on none)
    const givenOf = id => (entries[id]?.programmer === 'jtag' || mcuBoard(sys?.nodes.find(n => n.id === id)?.board)?.programmer === 'stlink' ? serialOf(sys?.nodes.find(n => n.id === id)) : null);
    // (said before anything is written)
    const shared = new Map();
    for (const id of ids) {
      const same = givenOf(id) ? ids.filter(x => givenOf(x) === givenOf(id)) : [];
      if (same.length < 2) continue;
      shared.set(id, sameBoardText(same, `serial ${givenOf(id)}`, same.every(x => movedProgrammer(sys.nodes.find(n => n.id === x)))));
      log(`ERROR: ${id}: not programmed: ${shared.get(id)}`);
    }
    for (const id of ids) {
      const node = sys?.nodes.find(n => n.id === id), r = { id, status: 'failed', image: images[id], programmer: 'Web Serial (its bootloader)', board: null, error: 'no such device' };
      nodes.push(r);
      // (its error, as it said it)
      const said = (l, c) => { const m = new RegExp(`^ERROR: ${id}: (.*)$`).exec(l); if (m) r.error = m[1]; log(l, c); };
      if (shared.has(id)) { Object.assign(r, { status: 'refused', programmer: null, error: shared.get(id) }); failed.push(id); continue; }
      // (a Raspberry Pi Pico's C program: its .uf2, #9231)
      if (entries[id]?.programmer === 'uf2') {
        try {
          Object.assign(r, { status: 'given', image: await makeUf2Here(id, images[id], l => R.log(l, '', { draw: appText })), programmer: null });
          given.push(id);
        } catch (e) { r.error = e.message; r.programmer = 'its .uf2'; log(`ERROR: ${id}: ${e.message}`); failed.push(id); }
        continue;
      }
      // (a MicroPython node's program over its raw REPL, #8945)
      if (entries[id]?.programmer === 'repl') {
        const { programReplHere, REPL_WEB_PROGRAMMER } = await import('./bench-repl-program.js');
        Object.assign(r, { programmer: REPL_WEB_PROGRAMMER, error: null });
        if (await programReplHere({ project: S.project.name, node, e: entries[id], log: said, boards })) { done.push(id); r.status = 'programmed'; } else failed.push(id);
        continue;
      }
      // (an FPGA device over its board's USB, #7984)
      if (entries[id]) {
        const { programFpgaHere, WEBUSB_PROGRAMMER } = await import('./bench-fpga-program.js');
        Object.assign(r, { programmer: WEBUSB_PROGRAMMER, error: null });
        const f = await programFpgaHere({ project: S.project.name, node, e: entries[id], log: said, serial: serialOf(node), ask: ask.includes(id), boards });
        if (f.ok) { done.push(id); r.status = 'programmed'; } else { failed.push(id); r.error ??= f.error; if (f.skipped) Object.assign(r, { status: 'refused', programmer: null, error: 'skipped' }); }
        continue;
      }
      const stm32 = node && mcuBoard(node.board)?.programmer === 'stlink';
      const way = stm32 ? await chooseWay({ id, board: node.board }) : null;
      if (stm32 && !way) { Object.assign(r, { status: 'refused', error: 'skipped', programmer: null }); log(`ERROR: ${id}: not programmed: skipped`); failed.push(id); continue; }
      if (stm32) r.programmer = (await import('./bench-stm32-program.js')).STM32_WAYS[way];
      const ok = !node ? false : stm32 ? await (await import('./bench-stm32-program.js')).programStm32Node({ project: S.project.name, node, image: images[id], via: way, log: said, serial: way === 'stlink' ? serialOf(node) : null, boards })
        : await programOverWebSerial({ project: S.project.name, node, image: images[id], log: said, boards });
      if (ok) { done.push(id); r.status = 'programmed'; } else failed.push(id);
    }
    for (const l of summaryLines(nodes)) log(l);
    const no = [...failed, ...Object.keys(refused)];
    log(`Program: ${done.length} device(s) programmed${done.length ? ` (${done.join(', ')})` : ''}, ${failed.length} failed${failed.length ? ` (${failed.join(', ')})` : ''}, ${Object.keys(refused).length} not programmed${Object.keys(refused).length ? ` (${Object.keys(refused).join(', ')})` : ''}${givenCount(given)}.`);
    if (!no.length) { R.log(`\nProcess "${name}" completed successfully`, 'ok'); return true; }
    R.failed(`the device(s) ${no.join(', ')} not programmed`);
    return false;
  } finally { procState.busy = false; }
}

// the browser edition's Program All / Program Device: the FPGA devices over their boards' USB (#7984), the Arduino nodes over
// Web Serial, the STM32 boards' over WebUSB or Web Serial (#6647), a MicroPython node's over its raw REPL on Web Serial
// (#8945), the others refused (a PIC24's PKOB4 and an MSP430's eZ-FET, their .hex offered; a CircuitPython node's copied by
// hand, #5697)
async function inBrowser(name, node) {
  const sys = shownSystem()?.system;
  if (!sys) { logError(`${name}: the bench is not open`); return false; }
  // (its builds' records read, #7787)
  const plan = await (await import('./firmware-first.js')).pagePlan(sys);
  const steps = plan.nodes.filter(e => node === '*' || e.id === node);
  if (!steps.length) { logError(`${name}: no device '${node}' to program on the bench`); return false; }
  const refused = {}, ids = [], images = {}, entries = {};
  const { fpgaRefusal } = steps.some(e => e.programmer === 'jtag') ? await import('./bench-fpga-program.js') : {};
  for (const e of steps) {
    if (['jtag', 'repl', 'uf2'].includes(e.programmer)) entries[e.id] = e;
    const why = e.programmer === 'jtag' ? fpgaRefusal(e, programRefusal)
      : e.programmer === 'circuitpy' ? programRefusal(e) || `the browser edition writes no drive: copy ${e.image} as code.py, with its folder's other .py files, to the Pico's CIRCUITPY drive`
        : e.programmer === 'microbit' ? programRefusal(e) || `the browser edition writes no drive: copy ${e.image} to the micro:bit's MICROBIT drive`
          : e.programmer === 'mspdebug' ? programRefusal(e) || `the browser edition reaches no eZ-FET: load its ${e.image} with UniFlash, or program it from the local server`
            // (a PIC24's PKOB4: its protocol is Microchip's own, not published, #8492)
            : e.programmer === 'pickit' ? programRefusal(e) || `the browser edition reaches no PKOB4 (its protocol is Microchip's own): load its ${e.image} with MPLAB IPE, or program it from the local server` : programRefusal(e);
    if (why) refused[e.id] = why; else { ids.push(e.id); images[e.id] = e.image; }
  }
  const ok = await overWebSerial(name, ids, images, refused, entries);
  if (Object.values(entries).some(e => e.programmer === 'jtag')) (await import('./bench-implement-tree.js')).planChanged({ draw: true });   // (a bitstream built first: its mark, #7988)
  for (const e of steps) if (['mspdebug', 'pickit'].includes(e.programmer) && !programRefusal(e)) await offerHex(e);
  return ok;
}

/** The node `node` (its id), or every node of the System ('*'), programmed on its board; whether it ended well. One run
 *  at a time, as an implementation. `label`: the process's name (an FPGA node's Program Device, a processor's Program, #6542). */
export async function runProgramNodes(node = '*', label = 'Program Device') {
  const name = node === '*' ? 'Program All' : `${label} (${node})`;
  if (procState.busy) { logError('A process is already running (use Stop to cancel it)'); return false; }
  // (an untrusted project's refused before any board or port is asked for, Web Serial's too, #6236: its Trust Project button)
  if (!isTrusted(S.project)) { logError(`${name}: ${untrustedMessage(S.project.name, 'programming the boards', S.project)}`); return false; }
  // (its microcontrollers' firmware built first when not built or out of date, #7787)
  const file = shownSystem()?.file;
  if (file && !await (await import('./firmware-first.js')).buildFirmwareFirst(file, node === '*' ? null : [node], { run: false })) return false;
  await (await import('./library-used-ui.js')).listUsedLibrary(node === '*' ? null : [node]);   // (an FPGA built first, #11288)
  if (api.standalone) return inBrowser(name, node);
  let plan;
  try { plan = await api.programPlan(S.project.name, node); } catch (e) { logError(`${name}: ${e.message}`); return false; }
  // (an Arduino's Program Device whose board the local server does not see: Web Serial offered, #5448)
  const lone = node !== '*' && plan.steps[0];
  // (#8945: a MicroPython node's too, over its raw REPL)
  const web = !!lone && lone.kind === 'mcu' && ['avrdude', 'repl'].includes(lone.programmer) && !!lone.image && (lone.choose || /has no serial port/.test(lone.refused || '')) && hasWebSerial();
  // (an STM32's Program whose board the local server does not see, or with no OpenOCD there: from this browser, #6647)
  if (lone?.programmer === 'stlink' && lone.image && (lone.choose || lone.tool?.available === false)) {
    const why = lone.tool?.available === false ? `the local server has no OpenOCD (${lone.tool.reason})` : 'the local server does not see its board';
    if (await dialog({ title: 'Program the STM32 Board', body: h('p', {}, `${lone.id}: ${why}: program it from this browser?`), buttons: [{ label: 'From This Browser…', value: 'yes', primary: true }, { label: 'Cancel', value: null }] })) return overWebSerial(name, [lone.id], { [lone.id]: lone.image });
    return false;
  }
  // (an MSP430 LaunchPad's Program with neither mspdebug nor MSP430Flasher on the local server: its .hex for UniFlash, #6648)
  // (a PIC24's with no MPLAB IPE there: its .hex for MPLAB IPE, #8492)
  if (['mspdebug', 'pickit'].includes(lone?.programmer) && lone.image && lone.tool?.available === false) {
    logError(`${name}: ${lone.id}: the local server cannot program it: ${lone.tool.reason}`);
    await offerHex(lone);
    return false;
  }
  if (web && !lone.choose) {
    if (await pickBoard(lone, [], true) === WEB_SERIAL) return overWebSerial(name, [lone.id], { [lone.id]: lone.image }, {}, replEntry(lone));
    return false;
  }
  // (the boards the other devices of the run have, matched or picked before, #11752)
  const chosen = {}, taken = new Set(plan.steps.filter(x => x.device && !x.refused).map(x => boardKey(plan.devices.find(d => deviceText(d) === deviceText(x.device)) ?? x.device, plan.devices)).filter(Boolean));
  for (const s of plan.steps.filter(x => x.choose)) {
    const key = await pickBoard(s, plan.devices, web, taken);
    if (key === WEB_SERIAL || key === BROWSER) return overWebSerial(name, [s.id], { [s.id]: s.image }, {}, replEntry(s));
    if (key != null && key !== STORED) { chosen[s.id] = key; taken.add(key); }
  }
  procState.busy = true;
  const R = startRun({ process: name, source: 'impl' });
  try {
    const { job } = await api.programSystem(S.project.name, node, chosen);
    runState.currentJob = job;
    runState.stopRequested = false;
    // (Silinx's own lines in the interface's language, a programmer's as it wrote them, #9231, #10298)
    const own = ownProgramLines(plan.steps.map(s => s.id));
    const res = await followJob(job, line => R.log(line, cls(line), own(line) ? { draw: appText } : {}));
    if (runState.stopRequested) { R.stopped(); return false; }
    for (const n of (res.result?.nodes ?? []).filter(x => x.status === 'given')) giveUf2(n.id, n.image.split('/').pop(), await api.readFileBytes(S.project.name, n.image), l => R.log(l, '', { draw: appText }));
    if (res.status === 'ok') { R.log(`\nProcess "${name}" completed successfully`, 'ok'); return true; }
    R.failed(res.error);
    return false;
  } catch (e) {
    R.log(`Process "${name}" failed: ${e.message}`, 'err');
    return false;
  } finally { procState.busy = false; runState.currentJob = null; }
}
