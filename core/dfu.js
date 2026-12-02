// USB DFU 1.1 over WebUSB, for the browser edition (#6639): the OrangeCrab's bootloader (its USB 1209:5af0 while its button
// is held as it is plugged in) takes the .bit as a DFU download into its alternate setting 0 ("0x00080000 Bitstream"),
// writes it into its SPI flash and, at the download's end, boots it. As dfu-util and openFPGALoader's DFU: the interface
// of class 0xFE, subclass 1 (DFU mode), its transfer size from its DFU functional descriptor (in the configuration's), the
// blocks DFU_DNLOAD'ed one by one, DFU_GETSTATUS polled after each (its bwPollTimeout waited) until dfuDNLOAD-IDLE, a
// zero-length DFU_DNLOAD to end, then the manifestation polled (the board may reset at once: its device gone, done).
// (the device's USB ids: core/usb-program.js DFU_FILTERS, which imports this module only to program: start-up's budget, #5093)

const DNLOAD = 1, GETSTATUS = 3, CLRSTATUS = 4, ABORT = 6;
const STATE = { appIDLE: 0, appDETACH: 1, dfuIDLE: 2, dfuDNLOAD_SYNC: 3, dfuDNBUSY: 4, dfuDNLOAD_IDLE: 5, dfuMANIFEST_SYNC: 6, dfuMANIFEST: 7, dfuMANIFEST_WAIT_RESET: 8, dfuUPLOAD_IDLE: 9, dfuERROR: 10 };
const STATE_NAME = Object.fromEntries(Object.entries(STATE).map(([k, v]) => [v, k.replace('_', '-')]));
const DEFAULT_TRANSFER = 4096;   // (the OrangeCrab's, if its descriptor does not say)

const fail = msg => { throw new Error(`DFU USB: ${msg}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** The DFU functional descriptor's wTransferSize in a configuration descriptor's bytes (type 0x21, 9 bytes), or null. */
export function dfuTransferSize(bytes) {
  for (let i = 0; i + 1 < bytes.length && bytes[i] > 0; i += bytes[i]) {
    if (bytes[i + 1] === 0x21 && bytes[i] >= 7) return bytes[i + 5] | (bytes[i + 6] << 8);
  }
  return null;
}

/** The device's DFU interface (class 0xFE, subclass 1) and its alternate setting `alt`: { iface, alt }. */
function dfuInterface(usb, alt) {
  for (const i of usb.configuration?.interfaces || []) {
    const a = i.alternates?.find(x => x.alternateSetting === alt) || null;
    if (a && a.interfaceClass === 0xfe && a.interfaceSubclass === 1) return { iface: i.interfaceNumber, alt };
  }
  return fail('no DFU interface: is the board in its bootloader? (hold its button while plugging it in)');
}

/** Download `data` (the .bit's bytes) into a DFU device's alternate setting (0: the OrangeCrab's bitstream): { bytes, blocks }. */
export async function programDfu(usb, data, { alt = 0, log = () => {}, wait = sleep } = {}) {
  try { await usb.open(); if (usb.configuration == null) await usb.selectConfiguration(1); } catch (e) { fail(e.message); }
  const { iface } = dfuInterface(usb, alt);
  await usb.claimInterface(iface);
  if (alt) await usb.selectAlternateInterface(iface, alt);
  const out = (request, value, body = new Uint8Array(0)) => usb.controlTransferOut({ requestType: 'class', recipient: 'interface', request, value, index: iface }, body);
  const status = async () => {
    const r = await usb.controlTransferIn({ requestType: 'class', recipient: 'interface', request: GETSTATUS, value: 0, index: iface }, 6);
    const b = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
    return { status: b[0], poll: b[1] | (b[2] << 8) | (b[3] << 16), state: b[4] };
  };
  try {
    // (a device left in dfuERROR, or mid-download, by an earlier try: cleared, aborted)
    let st = await status();
    if (st.state === STATE.dfuERROR) { await out(CLRSTATUS, 0); st = await status(); }
    if (st.state !== STATE.dfuIDLE) { await out(ABORT, 0); st = await status(); }
    if (st.state !== STATE.dfuIDLE) fail(`the device is in state ${STATE_NAME[st.state] ?? st.state}, not dfuIDLE`);
    let size = DEFAULT_TRANSFER;
    try {
      const r = await usb.controlTransferIn({ requestType: 'standard', recipient: 'device', request: 6, value: 0x0200, index: 0 }, 512);
      size = dfuTransferSize(new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength)) || DEFAULT_TRANSFER;
    } catch { /* the default */ }
    const blocks = Math.ceil(data.length / size);
    log(`DFU download: ${data.length} bytes in ${blocks} blocks of ${size}`);
    for (let n = 0; n < blocks; n++) {
      await out(DNLOAD, n, data.subarray(n * size, Math.min(data.length, (n + 1) * size)));
      for (;;) {
        st = await status();
        if (st.status !== 0 || st.state === STATE.dfuERROR) fail(`block ${n} refused (status ${st.status}, state ${STATE_NAME[st.state] ?? st.state})`);
        if (st.state === STATE.dfuDNLOAD_IDLE) break;
        await wait(st.poll);
      }
    }
    // (the end: a zero-length block, then the manifestation; a device that resets at once is gone, done)
    await out(DNLOAD, blocks);
    try {
      for (let tries = 0; tries < 200; tries++) {
        st = await status();
        if (st.status !== 0) fail(`the manifestation failed (status ${st.status})`);
        if (st.state === STATE.dfuIDLE || st.state === STATE.dfuMANIFEST_WAIT_RESET) break;
        await wait(st.poll);
      }
    } catch (e) { if (/^DFU USB: /.test(e.message)) throw e; }
    log('DFU download done: the board boots its new bitstream');
    return { bytes: data.length, blocks };
  } finally {
    try { await usb.releaseInterface(iface); } catch { /* gone */ }
    try { await usb.close(); } catch { /* gone */ }
  }
}
