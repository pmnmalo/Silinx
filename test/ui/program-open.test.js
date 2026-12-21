// UI: Configure Target Device of an ECP5 and of a Gowin project (#2298): no JTAG chain, the page of the open families
// (web/js/program-open.js), its .bit or .fs loaded into the FPGA's SRAM by the server's openFPGALoader (a fake one, set in the
// test server's config: a real board is never touched), its file read and checked; with no file, the design implemented
// first (No: nothing runs); a bitstream for another device refused, in the console; in Portuguese. The iCE40's flash:
// test/ui/ice40-device.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { ecp5Bit, gowinFs, nexusBit } from '../fixtures/open-bitstreams.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const BLINKY = 'module blinky(input clk, output reg [1:0] led);\n  reg [23:0] c = 0;\n  always @(posedge clk) begin c <= c + 1; led <= c[23:22]; end\nendmodule\n';
const CASES = {
  ecp5: { board: 'ulx3s', boardName: 'Radiona ULX3S', device: { family: 'ecp5', part: 'lfe5u-85f', package: 'cabga381', speed: '-6' }, ext: '.bit', usb: 'FT231X', fpgaBoard: 'ulx3s',
    constraints: ['constraints/top.lpf', 'LOCATE COMP "clk" SITE "G2";\nLOCATE COMP "led[0]" SITE "B2";\nLOCATE COMP "led[1]" SITE "C2";\nFREQUENCY PORT "clk" 25 MHZ;\n'],
    file: () => ecp5Bit({ size: 8192 }), other: () => ecp5Bit({ part: 'LFE5U-25F-6CABGA381', idcode: 0x41111043 }),
    refused: "bitstream was built for 'LFE5U-25F-6CABGA381' but the target device is 'LFE5U-85F': not programmed", fam: 'ECP5' },
  gowin: { board: 'tangnano9k', boardName: 'Sipeed Tang Nano 9K', device: { family: 'gowin', part: 'gw1nr-9c', package: 'qn88', speed: '-6' }, ext: '.fs', usb: 'BL702', fpgaBoard: 'tangnano9k',
    constraints: ['constraints/top.cst', 'IO_LOC "clk" 52;\nIO_LOC "led[0]" 10;\nIO_LOC "led[1]" 11;\n'],
    file: () => gowinFs(), other: () => gowinFs({ idcode: 0x0900281b }),
    refused: "bitstream is for the IDCODE 0x0900281b but the target device 'GW1NR-9C' is 0x1100481b: not programmed", fam: 'Gowin GW1NR-9C' },
  // (#6200) the MachXO3LF Starter Kit's FT2232H; the STEP-MXO2's STEP-FT232H module on its JTAG header, not the board's USB
  machxo3: { board: 'machxo3-sk', boardName: 'Lattice MachXO3LF Starter Kit', device: { family: 'machxo3', part: 'lcmxo3lf-6900c', package: 'bg256', speed: '-5' }, ext: '.bit', usb: 'FT2232H', fpgaBoard: 'machXO3SK',
    constraints: ['constraints/top.lpf', 'LOCATE COMP "clk" SITE "C8";\nLOCATE COMP "led[0]" SITE "H11";\nLOCATE COMP "led[1]" SITE "J13";\nFREQUENCY PORT "clk" 12 MHZ;\n'],
    file: () => ecp5Bit({ part: 'LCMXO3LF-6900C-5BG256C', idcode: 0x612bd043, size: 8192 }), other: () => ecp5Bit({ part: 'LCMXO3L-6900C-5BG256C', idcode: 0x412bd043 }),
    refused: "bitstream was built for 'LCMXO3L-6900C-5BG256C' but the target device is 'LCMXO3LF-6900C': not programmed", fam: 'MachXO3' },
  // (#9212) the Nexus's: its .bit's CRCs read, refused by its IDCODE alone
  crosslinknx: { board: 'crosslink-nx-evn', boardName: 'Lattice CrossLink-NX Evaluation Board', device: { family: 'crosslinknx', part: 'lifcl-40', package: 'bg400', speed: '-9' }, ext: '.bit', usb: 'FT2232H', fpgaBoard: 'crosslinknx_evn',
    constraints: ['constraints/top.pdc', 'ldc_set_location -site {L13} [get_ports {clk}]\nldc_set_location -site {E17} [get_ports {led[0]}]\nldc_set_location -site {F13} [get_ports {led[1]}]\n'],
    file: () => nexusBit(), other: () => nexusBit({ idcode: 0x310f1043 }),
    refused: "bitstream is for the IDCODE 0x310f1043 but the target device 'LIFCL-40' is 0x110f1043: not programmed", fam: 'CrossLink-NX' },
  certusnx: { board: 'certus-nx-versa', boardName: 'Lattice Certus-NX Versa Evaluation Board', device: { family: 'certusnx', part: 'lfd2nx-40', package: 'bg256', speed: '-8' }, ext: '.bit', usb: 'FT2232H', fpgaBoard: 'certusnx_versa_evn',
    constraints: ['constraints/top.pdc', 'ldc_set_location -site {F16} [get_ports {clk}]\nldc_set_location -site {B3} [get_ports {led[0]}]\nldc_set_location -site {A2} [get_ports {led[1]}]\n'],
    file: () => nexusBit({ idcode: 0x310f1043 }), other: () => nexusBit(),
    refused: "bitstream is for the IDCODE 0x110f1043 but the target device 'LFD2NX-40' is 0x310f1043: not programmed", fam: 'Certus-NX' },
  machxo2: { board: 'step-mxo2', boardName: 'STEP-MXO2 V1.1', device: { family: 'machxo2', part: 'lcmxo2-1200hc', package: 'mg132', speed: '-4' }, ext: '.bit', usb: 'STEP-FT232H', fpgaBoard: 'step-mxo2_v1.1',
    constraints: ['constraints/top.lpf', 'LOCATE COMP "clk" SITE "C1";\nLOCATE COMP "led[0]" SITE "N3";\nLOCATE COMP "led[1]" SITE "P2";\nFREQUENCY PORT "clk" 25 MHZ;\n'],
    file: () => ecp5Bit({ part: 'LCMXO2-1200HC-4MG132C', idcode: 0x012ba043, size: 8192 }), other: () => ecp5Bit({ part: 'LCMXO2-1200ZE-1MG132C', idcode: 0x012b2043 }),
    refused: "bitstream was built for 'LCMXO2-1200ZE-1MG132C' but the target device is 'LCMXO2-1200HC': not programmed", fam: 'MachXO2',
    programmer: 'openFPGALoader, through its programmer (STEP-FT232H)', ptProgrammer: 'openFPGALoader, pelo seu programador (STEP-FT232H)',
    note: 'The STEP-FT232H module on the JTAG header P3 (the board\'s micro USB powers it alone): the .bit loaded into the FPGA\'s SRAM, until the board is powered off.',
    ptNote: 'O módulo STEP-FT232H no conector JTAG P3 (a micro USB da placa só a alimenta): o .bit carregado na SRAM da FPGA, até a placa ser desligada.' },
};

for (const [family, c] of Object.entries(CASES)) {
  uiTest(`#2298 Configure Target Device on the ${c.fam}: Program FPGA loads its ${c.ext} with openFPGALoader -b ${c.fpgaBoard} -m; refused for another device; Portuguese`, E, async (page) => {
    const conf = path.join(env.tmp, 'config', 'config.json'), saved = await fs.readFile(conf, 'utf8');
    const fake = path.join(env.tmp, `fake-openFPGALoader-${family}`), called = path.join(env.tmp, `openFPGALoader-${family}.args`);
    await fs.writeFile(fake, `#!/bin/sh\necho "$@" >> '${called}'\necho "Done"\n`, { mode: 0o755 });
    // (no USB device of this computer's read: a Nexus board's Program counts those of its kind, #9212)
    const none = path.join(env.tmp, 'fake-usb-devices');
    await fs.writeFile(none, "#!/bin/sh\necho '[]'\n", { mode: 0o755 });
    await fs.writeFile(conf, JSON.stringify({ ...JSON.parse(saved), paths: { openFPGALoader: fake, 'usb-devices': none } }));
    const name = `Prog_${family}`, file = path.join(env.server.workspace, name, 'build', `blinky${c.ext}`);
    try {
      await makeProject(env, { name, board: c.board, device: c.device, files: { 'src/blinky.v': BLINKY, [c.constraints[0]]: c.constraints[1] }, top: 'blinky', constraints: c.constraints[0] });
      await page.openProject(name);
      await page.setView('impl');
      await page.treeRow('#hier', 'blinky');
      await page.treeRow('#procs', 'Configure Target Device', { dbl: true, exact: true });
      await page.waitFor((ext) => document.querySelector('.doc:not([hidden]) .imp-file')?.textContent === `No ${ext} yet — run "Generate Programming File" first.`, [c.ext], { what: 'the program page' });
      const shown = () => page.eval(() => ((d) => [[...d.querySelectorAll('.doc-status .ds-f')].map((f) => f.textContent).join(' · '), ...[...d.querySelectorAll('.imp-settings > *, .imp-file, .open-program, .open-program + span, .note-box')].map((e) => e.textContent)])(document.querySelector('.open-program').closest('.page-doc')));
      const note = `${c.note || `The on-board ${c.usb} (JTAG): the ${c.ext} loaded into the FPGA's SRAM, until the board is powered off.`}\nNot yet tested on a real board.`;
      assert.deepEqual(await shown(), [`${c.fam} · SRAM · ${c.boardName}`, 'Board:', c.boardName, 'Programmer:', c.programmer || `openFPGALoader, through the board's USB (${c.usb})`,
        `Configuration file (${c.ext}):`, `build/blinky${c.ext}`, `No ${c.ext} yet — run "Generate Programming File" first.`, 'Program FPGA',
        `Loads the ${c.ext} into the FPGA's SRAM: the design runs until the board is powered off.`, note]);
      // its tab: Program FPGA, not iMPACT
      assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.tab.active, .doc-tab.active')].map((t) => t.textContent.replace('✕', '').trim()).filter((t) => /Program FPGA|iMPACT/.test(t))), ['Program FPGA']);
      // no file: implement it first? No: nothing runs
      await page.click('.doc:not([hidden]) .open-program');
      await page.waitDialog('Program FPGA');
      assert.match(await page.eval(() => [...document.querySelectorAll('.dlg-overlay')].pop().textContent), new RegExp(`There is no build/blinky\\${c.ext} yet\\. Implement the design and generate it now\\?`));
      await page.dialogButton('No');
      await fs.access(called).then(() => assert.fail('openFPGALoader ran'), () => {});
      // its file there: loaded, no question (the SRAM, as iMPACT's Program FPGA), no warning
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, c.file());
      await page.click('.doc:not([hidden]) .open-program');
      await page.waitConsole(/FPGA programmed: the design runs until the board is powered off\./, { timeout: 30000 }).catch(async (e) => { throw new Error(`${e.message}\n${(await page.consoleText()).slice(-2500)}`); });
      let log = await page.consoleText();
      assert.deepEqual(log.split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
      assert.match(log, new RegExp(`Programming \\(SRAM, volatile\\) with openFPGALoader board=${c.fpgaBoard}`));
      assert.equal(await fs.readFile(called, 'utf8'), `-b ${c.fpgaBoard} -m ${file}\n`);
      assert.equal(await page.eval(() => document.querySelector('.open-program').closest('.page').querySelector('.imp-file').textContent), `Configuration file: build/blinky${c.ext} (${c.file().length} bytes)`);
      // a bitstream for another device: refused, in the console; openFPGALoader not run again
      await fs.writeFile(file, c.other());
      await page.click('.doc:not([hidden]) .open-program');
      await page.waitConsole(/Programming the FPGA failed:/, { timeout: 30000 });
      log = await page.consoleText();
      assert.ok(log.includes(`Programming the FPGA failed: ${c.refused}`), log.slice(-1500));
      assert.equal((await fs.readFile(called, 'utf8')).split('\n').length, 2);
      // in Portuguese: the page translated
      await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
      try {
        assert.deepEqual(await shown(), [`${c.fam} · SRAM · ${c.boardName}`, 'Placa:', c.boardName, 'Programador:', c.ptProgrammer || `openFPGALoader, pela USB da placa (${c.usb})`,
          `Ficheiro de configuração (${c.ext}):`, `build/blinky${c.ext}`, `Ficheiro de configuração: build/blinky${c.ext} (${c.other().length} bytes)`, 'Programar FPGA',
          `Carrega o ${c.ext} na SRAM da FPGA: o projeto corre até a placa ser desligada.`,
          `${c.ptNote || `O ${c.usb} da placa (JTAG): o ${c.ext} carregado na SRAM da FPGA, até a placa ser desligada.`}\nAinda não testado numa placa real.`]);
      } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
    } finally { await fs.writeFile(conf, saved); }
  });
}
