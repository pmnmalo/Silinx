// One board, one device in a run of Program (#11752): two Arduino Unos on the bench never both written on one board, whether it is
// picked for both, picked for one and stored for the other, or stored for both; the browser edition's the same, over Web Serial and
// WebUSB (stand-ins: no real board). The refusals in English and in Portuguese.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { memStorage } from './fixtures/mem-storage.js';
import { matchBoards, boardLines, storedElsewhere } from '../core/bench-usb.js';
import { programSteps, stepLine, runBoards } from '../core/bench-program.js';

registerHooks({ resolve: (s, c, next) => {
  if (s === 'silinx-examples') return { url: 'data:text/javascript,export default {}', shortCircuit: true };
  return next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c);
} });
globalThis.localStorage ??= memStorage();
localStorage.setItem('silinx.lang', 'pt');   // (the refusals' translations; the runs' lines are in English)

const A = { vendor: '2341', product: '0043', serial: 'A1', port: '/dev/a' }, B = { vendor: '2341', product: '0043', serial: 'B2', port: '/dev/b' };
const TA = 'USB 2341:0043, serial A1 (port /dev/a)';
const uno = (id, serial) => ({ id, kind: 'mcu', board: 'arduino-uno', ...(serial ? { usb: { serial } } : {}) });
const entry = (id) => ({ id, kind: 'mcu', programmer: 'avrdude', image: `${id}/build/main.hex`, state: 'built' });
const steps = (nodes, devices, o) => programSteps({ nodes: nodes.map((n) => entry(n.id)) }, matchBoards({ nodes }, devices), devices, o);
const said = (list) => list.map((s) => [s.id, s.device?.serial ?? null, s.refused, s.warning]);

test('#11752 a board picked for two devices is the first one\'s: the second refused, by its serial number or its port', () => {
  const taken = `its board (${TA}) is ua's already: a board holds one device's program`, hand = `its board chosen by hand: ${TA}`;
  for (const ub of ['A1', '/dev/a']) {
    const [a, b] = steps([uno('ua'), uno('ub')], [A, B], { chosen: { ua: 'A1', ub } });
    assert.deepEqual([[a.device, a.refused, a.warning], b.refused, stepLine(b)], [[A, null, hand], taken, `ub: not programmed: ${taken}`]);
  }
  // (each its own: both programmed)
  assert.deepEqual(said(steps([uno('ua'), uno('ub')], [A, B], { chosen: { ua: 'B2', ub: 'A1' } })), [
    ['ua', 'B2', null, 'its board chosen by hand: USB 2341:0043, serial B2 (port /dev/b)'], ['ub', 'A1', null, hand]]);
  // (one stored, the same picked for the other; the other's alone, asked for by hand: programmed, as asked)
  assert.equal(steps([uno('ua', 'A1'), uno('ub')], [A, B], { chosen: { ub: 'A1' } })[1].refused, taken);
  assert.deepEqual(said(steps([uno('ua', 'A1'), uno('ub')], [A, B], { node: 'ub', chosen: { ub: 'A1' } })), [['ub', 'A1', null, hand]]);
  // (a step refused takes no board)
  const plan = { nodes: [{ ...entry('ua'), state: 'not built', reason: 'no hex' }, entry('ub')] };
  assert.equal(programSteps(plan, matchBoards({ nodes: [uno('ua'), uno('ub')] }, [A]), [A], { chosen: { ua: 'A1', ub: 'A1' } })[1].refused, null);
});

test('#11752 a board stored for two devices is neither\'s, nor a third one\'s: said once', () => {
  const same = `ua, ub: the same board is given to each (${TA}): identify each one's board, or give each its own serial number`;
  const m = matchBoards({ nodes: [uno('ua', 'A1'), uno('ub', 'A1'), uno('uc')] }, [A]);
  assert.deepEqual(m.nodes.map((n) => [n.id, n.device, n.message]), [['ua', null, same], ['ub', null, same], ['uc', null, m.nodes[2].message]]);
  assert.match(m.nodes[2].message, /^uc: no board connected for it \(/);
  assert.deepEqual(boardLines(m, [A]).filter((l) => l.startsWith('WARNING: ua')), [`WARNING: ${same}`]);
  // (picked by hand for one of them: that one)
  assert.deepEqual(said(steps([uno('ua', 'A1'), uno('ub', 'A1')], [A, B], { chosen: { ua: 'A1' } })), [['ua', 'A1', null, `its board chosen by hand: ${TA}`], ['ub', null, same, null]]);
});

test('#11752 two boards of one serial number, or with none, are two: each its port; none left said with who has each', () => {
  const clone = (port, serial) => ({ vendor: '2341', product: '0043', ...(serial ? { serial } : {}), port });
  for (const serial of ['0001', null]) {
    const two = [clone('/dev/a', serial), clone('/dev/b', serial)], s = serial ? 'serial 0001' : 'no serial number';
    assert.deepEqual(steps([uno('ua'), uno('ub')], two, { chosen: { ua: '/dev/a', ub: '/dev/b' } }).map((x) => [x.device?.port, x.refused]), [['/dev/a', null], ['/dev/b', null]]);
    assert.equal(steps([uno('ua'), uno('ub'), uno('uc')], two, { chosen: { ua: '/dev/a', ub: '/dev/b' } })[2].refused,
      `no board left for it: ua has USB 2341:0043, ${s} (port /dev/a); ub has USB 2341:0043, ${s} (port /dev/b)`);
  }
});

test('#11752 a programmer moved from board to board: several devices\' when stored, each programmed alone; one of them in Program All', () => {
  const L = { vendor: '0483', product: '3748', serial: 'L1' }, TL = 'USB 0483:3748, serial L1';
  const pill = (id, serial) => ({ ...uno(id, serial), board: 'bluepill' }), both = [pill('pa', 'L1'), pill('pb', 'L1')];
  const run = (nodes, o) => programSteps({ nodes: nodes.map((n) => ({ ...entry(n.id), programmer: 'stlink' })) }, matchBoards({ nodes }, [L], o), [L], o).map((s) => [s.id, s.device?.serial ?? null, s.refused]);
  assert.equal(storedElsewhere(both, 'pb', 'L1'), null);
  for (const id of ['pa', 'pb']) assert.deepEqual(run(both, { node: id }), [[id, 'L1', null]]);
  const same = `pa, pb: the same programmer is given to each (${TL}), which does not say whose board is on it: move it to each one's board and program each alone`;
  assert.deepEqual(run(both), [['pa', null, same], ['pb', null, same]]);
  assert.deepEqual(run([pill('pa'), pill('pb')], { chosen: { pa: 'L1' } }), [['pa', 'L1', null], ['pb', null, `its programmer (${TL}) is pa's in this run: move it to this device's board and program it alone`]]);
  // (a board of its own: one device's; alone, the one it is given all the same)
  const why = "the board A1 is ua's already: a board is one device's (forget it in ua first)";
  assert.deepEqual([storedElsewhere([uno('ua', 'A1'), uno('ub')], 'ub', 'A1'), storedElsewhere([uno('ua', 'A1'), uno('ub')], 'ua', 'A1'), storedElsewhere([uno('ua', 'A1'), pill('pb')], 'pb', 'A1')], [why, null, null]);
  const unos = [uno('ua', 'A1'), uno('ub', 'A1')];
  assert.equal(programSteps({ nodes: unos.map((n) => entry(n.id)) }, matchBoards({ nodes: unos }, [A], { node: 'ub' }), [A], { node: 'ub' })[0].device, A);
});

test('#11752 the browser edition stores one board for one device, by the same rule', async () => {
  const { api } = await import('../web/js/api-local.js');
  const part = (id, label, x) => ({ id, type: 'arduino-uno', x, y: 0, label });
  await api.createProject({ name: 'two', start: 'multi' });
  await api.writeFile('two', 'bench.circ.json', JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [part('A1', 'ua', 0), part('A2', 'ub', 300)], wires: [] }));
  for (const d of ['ua', 'ub']) await api.writeFile('two', `${d}/main.asm`, 'l: rjmp l\n');
  await api.rememberBoard('two', 'ua', 'A1');
  await assert.rejects(api.rememberBoard('two', 'ub', 'A1'), { message: "ub: the board A1 is ua's already: a board is one device's (forget it in ua first)" });
  assert.deepEqual((await api.boardSerials('two')).serials, { ua: 'A1' });
  await api.rememberBoard('two', 'ua', null);
  await api.rememberBoard('two', 'ub', 'A1');
  assert.deepEqual((await api.boardSerials('two')).serials, { ua: null, ub: 'A1' });
});

test('#11752 the refusals in Portuguese', async () => {
  const { lateDictionaries, t: pt } = await import('../web/js/i18n.js');
  await lateDictionaries;
  const at = 'USB 2341:0043, número de série A1 (porta /dev/a)';
  assert.equal(pt(`its board (${TA}) is ua's already: a board holds one device's program`), `a sua placa (${at}) já é a de ua: uma placa tem o programa de um só dispositivo`);
  assert.equal(pt(`ua, ub: the same board is given to each (${TA}): identify each one's board, or give each its own serial number`),
    `ua, ub: a mesma placa está dada a cada um (${at}): identifique a placa de cada um, ou dê a cada um o seu número de série`);
  for (const [en, said] of [
    [`pa, pb: the same programmer is given to each (${TA}), which does not say whose board is on it: move it to each one's board and program each alone`, `pa, pb: o mesmo programador está dado a cada um (${at}), e não diz de quem é a placa ligada a ele: mude-o para a placa de cada um e programe cada um sozinho`],
    [`its programmer (${TA}) is pa's in this run: move it to this device's board and program it alone`, `o seu programador (${at}) é o de pa nesta execução: mude-o para a placa deste dispositivo e programe-o sozinho`],
    [`no board left for it: ua has ${TA}`, `nenhuma placa sobra para ele: ua tem ${at}`],
    ["ub: the board A1 is ua's already: a board is one device's (forget it in ua first)", 'ub: a placa A1 já é a de ua: uma placa é de um só dispositivo (esqueça-a primeiro em ua)'],
  ]) assert.equal(pt(en), said);
  assert.equal(pt(`ERROR: ub: not programmed: its board (${TA}) is ua's already: a board holds one device's program`), `ERROR: ub: não programado: a sua placa (${at}) já é a de ua: uma placa tem o programa de um só dispositivo`);
});

test('#11752 the browser edition: a serial port, then an FPGA board, chosen for a second device of the run: refused, never opened', async () => {
  let opened = 0, lists = 0;
  const port = { getInfo: () => ({ usbVendorId: 0x2341, usbProductId: 0x43 }), open: async () => { opened++; throw new Error('the stand-in'); } };
  const usbBoard = (serialNumber) => ({ vendorId: 0x1443, productId: 0x0007, productName: 'Basys2', serialNumber, configuration: null, close: async () => {}, open: async () => { opened++; throw new Error(`the stand-in ${serialNumber}`); } });
  const a = usbBoard('AAA'), b = usbBoard('BBB');
  let granted = [a], choice = a;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { usb: { getDevices: async () => granted, requestDevice: async () => { lists++; return choice; }, addEventListener() {} } } });
  const { api } = await import('../web/js/api-local.js');
  const { programOverWebSerial } = await import('../web/js/bench-serial-program.js');
  const { api: server } = await import('../web/js/api.js'), read = server.readFile;
  server.readFile = async () => ':0400000001E0FFCF4D\n:00000001FF\n';
  const log = [], nav = { serial: { requestPort: async () => port } }, boards = runBoards();
  try { for (const id of ['ua', 'ub']) await programOverWebSerial({ project: 'p', node: uno(id), image: 'm.hex', log: (l) => log.push(l), nav, boards }); } finally { server.readFile = read; }
  assert.equal(opened, 1, log.join('\n'));
  assert.match(log.at(-1), /^ERROR: ub: its board \(.+\) is ua's already: a board holds one device's program$/);
  // (the FPGAs': the one board this browser may use taken for the first; the second's asked for, in the browser's list)
  const run = async (id, run) => {
    const { job } = await api.program({ bitData: new Uint8Array(64), bitfile: 'top.bit', board: 'basys2', force: true, boards: run, id });
    let j = await api.job(job, 0);
    for (let k = 0; k < 400 && j.status === 'running'; k++) { await new Promise((r) => setTimeout(r, 5)); j = await api.job(job, 0); }
    return j.error;
  };
  const fpgas = runBoards();
  const first = await run('fa', fpgas);
  assert.deepEqual([/already/.test(first), lists], [false, 0], first);
  assert.ok(fpgas.has(a), first);
  assert.equal(await run('fb', fpgas), "its board (serial AAA) is fa's already: a board holds one device's program");
  assert.equal(lists, 1);
  // (another granted: its own, not asked)
  granted = [a, b]; choice = null;
  await run('fb', fpgas);
  assert.deepEqual([fpgas.has(b), lists], [true, 1]);
});
