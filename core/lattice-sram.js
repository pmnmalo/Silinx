// Silinx - a Lattice FPGA's SRAM loaded with ecppack's .bit over JTAG, for the browser edition (#2298, #6200): the ECP5's (the
// ULX3S's FT231X, core/ft231x-jtag.js) and the MachXO2's and MachXO3's (an FT2232H's or FT232H's MPSSE, core/ftdi-jtag.js), as
// Lattice's sysCONFIG says for both (TN1260, the ECP5's; FPGA-TN-02155, the MachXO2's and MachXO3's): ISC_ENABLE, ISC_ERASE of
// the SRAM, LSC_INIT_ADDRESS, LSC_BITSTREAM_BURST, the status, ISC_DISABLE (the instructions openFPGALoader's SRAM path uses);
// the status register's bits the same. The port is any JTAG port with the Adept's methods (core/adept.js Djtg).
import { Chain, JtagSeq, byterev, secs } from './adept.js';
import { ecp5BitInfo, idHex } from './open-bitstream.js';

// sysCONFIG's instructions (8-bit IR) and its status's bits (the ECP5's names, the MachXO2's and MachXO3's the same)
export const ECP5 = { IDCODE: 0xe0, STATUS: 0x3c, ISC_ENABLE: 0xc6, ISC_ERASE: 0x0e, INIT_ADDRESS: 0x46, BURST: 0x7a, ISC_DISABLE: 0x26, BYPASS: 0xff };
export const ECP5_STATUS = { DONE: 1 << 8, ISC_EN: 1 << 9, BUSY: 1 << 12, FAIL: 1 << 13, CHECK_SHIFT: 23, CHECK_MASK: 0x0f << 23 };

const wait = ms => new Promise(r => setTimeout(r, ms));

/**
 * A Lattice FPGA's SRAM loaded with a .bit (ecppack's) through `port`, opened (closed at the end): ISC mode entered for the
 * SRAM, the SRAM erased (BUSY waited for), the configuration from its preamble on sent with LSC_BITSTREAM_BURST (each byte its
 * most significant bit first, as the FPGA reads it), its check read in the status, ISC mode left; DONE read in the status.
 * programmer: the log's name of the USB; family, fpga: the FPGA looked for on the chain (its name, its parts' names);
 * fail, ours: the USB's errors (their prefix).
 */
export async function loadLatticeSram(port, bit, { programmer, family = 'ECP5', fpga: names = /^lfe5/, fail, ours, idcode = null, log = () => {}, maxPolls = 2000, sleep = wait, now = () => performance.now() }) {
  let info;
  try { info = ecp5BitInfo(bit); } catch (e) { fail(e.message); }
  const data = bit.subarray(info.dataOffset);
  const start = now();
  try {
    log(`Programmer: ${programmer}, from the browser (WebUSB)`);
    const chain = new Chain(port);
    await ours(() => chain.init());
    const fpga = chain.devices.find(d => d.kind === 'fpga' && names.test(d.name));
    if (!fpga) fail(`no ${family} FPGA on the JTAG chain (found ${chain.devices.map(d => d.name).join(', ') || 'nothing'})`);
    log(`JTAG chain: ${[...chain.devices].reverse().map(d => d.name.toUpperCase()).join(' → ')}`);
    if (idcode != null && (fpga.idcode >>> 0) !== (idcode >>> 0)) fail(`the board's FPGA is a ${fpga.name.toUpperCase()} (IDCODE ${idHex(fpga.idcode)}), the bitstream is for ${idHex(idcode)}`);
    const seq = () => new JtagSeq(chain);
    const status = async () => { const s = seq(); s.ir(fpga, ECP5.STATUS); const c = s.dr(fpga, 0, 32, true); await s.run(); return c.num >>> 0; };
    const hex = v => `0x${v.toString(16).padStart(8, '0')}`;
    const notBusy = async what => {
      for (let polls = 0; ; polls++) {
        const st = await status();
        if (!(st & ECP5_STATUS.BUSY)) return st;
        if (polls >= maxPolls) fail(`the FPGA stayed busy (${what}, status ${hex(st)})`);
        await sleep(1);
      }
    };
    // ISC mode, for the SRAM (its DR 0x00); then the SRAM erased (0x01)
    let s = seq();
    s.ir(fpga, ECP5.ISC_ENABLE); s.dr(fpga, 0x00, 8); s.rti(1000);
    await s.run();
    let st = await notBusy('ISC_ENABLE');
    if (!(st & ECP5_STATUS.ISC_EN)) fail(`the FPGA did not enter its configuration mode (status ${hex(st)})`);
    log('Erasing the SRAM');
    s = seq();
    s.ir(fpga, ECP5.ISC_ERASE); s.dr(fpga, 0x01, 8); s.rti(1000);
    await s.run();
    await notBusy('erasing');
    log(`LSC_BITSTREAM_BURST: ${data.length} bytes`);
    const t = now();
    s = seq();
    s.ir(fpga, ECP5.INIT_ADDRESS); s.rti(1000);
    s.ir(fpga, ECP5.BURST); s.rti(2);
    s.dr(fpga, byterev(data), data.length * 8);
    s.rti(1000);
    await s.run();
    log(`  bitstream: ${data.length * 8} bits in ${secs(now() - t)}`);
    st = await status();
    const check = (st & ECP5_STATUS.CHECK_MASK) >>> ECP5_STATUS.CHECK_SHIFT;
    if (check === 1) fail('the FPGA refused the bitstream: its IDCODE is another device\'s');
    if (check || (st & ECP5_STATUS.FAIL)) fail(`the FPGA refused the bitstream (status ${hex(st)}, configuration check ${check}): a corrupt file?`);
    s = seq();
    s.ir(fpga, ECP5.ISC_DISABLE); s.rti(1000);
    await s.run();
    st = await notBusy('ISC_DISABLE');
    s = seq(); s.ir(fpga, ECP5.BYPASS); await s.run();
    if (st & ECP5_STATUS.ISC_EN) fail(`the FPGA did not leave its configuration mode (status ${hex(st)})`);
    if (!(st & ECP5_STATUS.DONE)) fail(`DONE did not go high (status ${hex(st)}): the bitstream was not accepted`);
    log(`DONE: the FPGA is configured in ${secs(now() - start)}`);
    return { fpga: fpga.name, status: st };
  } finally { await port.close(); }
}
