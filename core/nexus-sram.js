// Silinx - a Lattice Nexus FPGA's SRAM loaded with prjoxide's .bit over JTAG, for the browser edition (#9212): the CrossLink-NX's
// and the Certus-NX's (their boards' FT2232H, core/ftdi-jtag.js). Lattice's sysCONFIG as the ECP5's (core/lattice-sram.js), but
// its status is of 64 bits, its erase's operand 0x00, and the configuration logic is reset first: the steps, their clocks and
// their waits are those openFPGALoader 1.2.0 sends (src/lattice.cpp program_mem), which its doc says work on both boards; its
// clock too, 1 MHz. Not tried from the browser on a board. The file is read whole first (core/nexus-bitstream.js). Imported
// when it programs.
import { Chain, JtagSeq, byterev, secs } from './adept.js';
import { ecp5BitInfo, idHex } from './open-bitstream.js';

const NX = { PRELOAD: 0x1c, STATUS: 0x3c, ISC_ENABLE: 0xc6, REFRESH: 0x79, DEVICE_CONTROL: 0x7d, ISC_ERASE: 0x0e, INIT_ADDRESS: 0x46, BURST: 0x7a, ISC_DISABLE: 0x26, CHECK_BUSY: 0xf0, BYPASS: 0xff };
// (all in the status's low 32 bits; the bitstream engine's error code: bits 24 to 27)
const DONE = 1 << 8, ISC_EN = 1 << 9, BUSY = 1 << 12, FAIL = 1 << 13;
const ENGINE = ['', 'its IDCODE is another device\'s', 'an illegal command', 'its CRC is wrong', 'its preamble is wrong', 'the configuration was aborted', 'too much data', 'larger than the SRAM',
  'its authentication failed', 'its authentication is not set up', 'the configuration timed out'];
const BSCAN = 362;   // the boundary scan register's bits

const wait = ms => new Promise(r => setTimeout(r, ms));

/**
 * A Nexus FPGA's SRAM loaded with a .bit through `port`, opened (closed at the end). programmer: the log's name of the USB;
 * idcode: the file's (null: not compared, a file programmed by force); fail, ours: the USB's errors (their prefix).
 */
export async function loadNexusSram(port, bit, { programmer, fail, ours, idcode = null, log = () => {}, maxPolls = 2000, sleep = wait, now = () => performance.now() }) {
  const data = bit.subarray(ecp5BitInfo(bit).dataOffset);
  const start = now();
  try {
    log(`Programmer: ${programmer}, from the browser (WebUSB)`);
    await port.setClock(1);
    const chain = new Chain(port);
    await ours(() => chain.init());
    const fpga = chain.devices.find(d => d.kind === 'fpga' && /^(lifcl|lfd2nx)/.test(d.name));
    if (!fpga) fail(`no CrossLink-NX / Certus-NX FPGA on the JTAG chain (found ${chain.devices.map(d => d.name).join(', ') || 'nothing'})`);
    log(`JTAG chain: ${[...chain.devices].reverse().map(d => d.name.toUpperCase()).join(' → ')}`);
    if (idcode != null && (fpga.idcode >>> 0) !== (idcode >>> 0)) fail(`the board's FPGA is a ${fpga.name.toUpperCase()} (IDCODE ${idHex(fpga.idcode)}), the bitstream is for ${idHex(idcode)}`);
    const run = async f => { const s = new JtagSeq(chain), r = f(s); await s.run(); return r; };
    // (an instruction, its operand of a byte if any, then clocks in Run-Test/Idle)
    const send = (op, operand, clocks) => run(s => { s.ir(fpga, op); if (operand != null) s.dr(fpga, operand, 8); s.rti(clocks); });
    const status = async () => {
      const c = await run(s => { s.ir(fpga, NX.STATUS); const r = s.dr(fpga, 0, 64, true); s.rti(1000); return r; });
      const b = c.bytes;
      return { low: (b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)) >>> 0, hex: `0x${[...b].reverse().map(x => x.toString(16).padStart(2, '0')).join('')}` };
    };
    const notBusy = async what => {
      for (let polls = 0; ; polls++) {
        const c = await run(s => { s.ir(fpga, NX.CHECK_BUSY); const r = s.dr(fpga, 0, 8, true); s.rti(1000); return r; });
        if (!c.bytes[0]) return;
        if (polls >= maxPolls) fail(`the FPGA stayed busy (${what}, status ${(await status()).hex})`);
        await sleep(1);
      }
    };
    await run(s => { s.ir(fpga, NX.PRELOAD); s.rti(1); s.dr(fpga, new Uint8Array((BSCAN + 7) >> 3).fill(0xff), BSCAN); s.rti(1); });
    // ISC mode, for the SRAM; the configuration logic reset
    await send(NX.ISC_ENABLE, 0x00, 1000);
    await notBusy('ISC_ENABLE');
    let st = await status();
    if (!(st.low & ISC_EN)) fail(`the FPGA did not enter its configuration mode (status ${st.hex})`);
    await send(NX.REFRESH, null, 2);
    for (const v of [0x08, 0x00]) { await send(NX.DEVICE_CONTROL, v, 1000); await notBusy('LSC_DEVICE_CONTROL'); }
    log('Erasing the SRAM');
    await send(NX.ISC_ERASE, 0x00, 100);
    await sleep(1000);
    await notBusy('erasing');
    st = await status();
    if (st.low & (FAIL | DONE)) fail(`the SRAM was not erased (status ${st.hex})`);
    log(`LSC_BITSTREAM_BURST: ${data.length} bytes`);
    const t = now();
    await send(NX.INIT_ADDRESS, null, 1000);
    await run(s => { s.ir(fpga, NX.BURST); s.rti(2); s.dr(fpga, byterev(data), data.length * 8); s.rti(1000); });
    log(`  bitstream: ${data.length * 8} bits in ${secs(now() - t)}`);
    st = await status();
    const code = (st.low >>> 24) & 0x0f;
    if (code) fail(`the FPGA refused the bitstream: ${ENGINE[code] || `error ${code}`} (status ${st.hex})`);
    if (st.low & (FAIL | BUSY)) fail(`the FPGA refused the bitstream (status ${st.hex})`);
    if (!(st.low & DONE)) fail(`DONE did not go high (status ${st.hex}): the bitstream was not accepted`);
    await send(NX.BYPASS, null, 1);
    await send(NX.ISC_DISABLE, null, 2);
    await send(NX.BYPASS, null, 100);
    await notBusy('ISC_DISABLE');
    st = await status();
    if (st.low & ISC_EN) fail(`the FPGA did not leave its configuration mode (status ${st.hex})`);
    await send(NX.BYPASS, null, 100);
    await sleep(1000);
    await run(s => { for (let i = 0; i < 5; i++) s.clock(1); });   // Test-Logic-Reset
    log(`DONE: the FPGA is configured in ${secs(now() - start)}`);
    return { fpga: fpga.name, status: st.low };
  } finally { await port.close(); }
}
