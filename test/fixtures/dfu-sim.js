// A simulated DFU 1.1 device over WebUSB (#6639): the OrangeCrab's bootloader, as core/dfu.js drives it. Its configuration's
// DFU interface (class 0xFE, subclass 1, alternate settings 0 and 1), its functional descriptor's transfer size; DFU_DNLOAD
// blocks kept (dfuDNBUSY for `busy` GETSTATUS polls each, then dfuDNLOAD-IDLE), the zero-length block's manifestation (or a
// reset: the device gone); an error state to start from, a refused block.
const DNLOAD = 1, GETSTATUS = 3, CLRSTATUS = 4, ABORT = 6;

export function dfuBoard({ transferSize = 4096, busy = 1, startState = 2, refuseBlock = -1, resetOnManifest = false, descriptor = true } = {}) {
  const st = { opened: false, claimed: null, alt: 0, state: startState, status: 0, blocks: [], requests: [], manifested: false, closed: false };
  const cfg = [9, 2, 27, 0, 1, 1, 0, 0x80, 50,
    9, 4, 0, 0, 0, 0xfe, 1, 2, 0,
    ...(descriptor ? [9, 0x21, 0x0d, 0xff, 0x00, transferSize & 0xff, transferSize >> 8, 0x10, 0x01] : [])];
  let pending = 0;
  const reply = (bytes) => ({ status: 'ok', data: new DataView(Uint8Array.from(bytes).buffer) });
  const usb = {
    configuration: null,
    async open() { st.opened = true; },
    async selectConfiguration() {
      usb.configuration = { interfaces: [{ interfaceNumber: 0, alternates: [0, 1].map(a => ({ alternateSetting: a, interfaceClass: 0xfe, interfaceSubclass: 1 })) }] };
    },
    async claimInterface(i) { st.claimed = i; },
    async selectAlternateInterface(i, a) { st.alt = a; },
    async releaseInterface() { st.claimed = null; },
    async close() { st.closed = true; },
    async controlTransferIn(setup) {
      if (setup.requestType === 'standard') return reply(cfg);
      if (st.gone) throw new Error('NetworkError: device disconnected');
      st.requests.push('GETSTATUS');
      if (setup.request !== GETSTATUS) throw new Error(`unexpected request ${setup.request}`);
      if (st.state === 4 && pending-- <= 0) st.state = 5;
      else if (st.state === 6) { st.state = 7; st.manifested = true; }
      else if (st.state === 7) { st.state = 2; }
      return reply([st.status, 10, 0, 0, st.state, 0]);
    },
    async controlTransferOut(setup, data) {
      if (st.gone) throw new Error('NetworkError: device disconnected');
      if (setup.request === CLRSTATUS) { st.requests.push('CLRSTATUS'); st.state = 2; st.status = 0; return { status: 'ok' }; }
      if (setup.request === ABORT) { st.requests.push('ABORT'); st.state = 2; return { status: 'ok' }; }
      if (setup.request !== DNLOAD) throw new Error(`unexpected request ${setup.request}`);
      st.requests.push(`DNLOAD ${setup.value} ${data?.length ?? 0}`);
      if (!data || data.length === 0) {
        if (resetOnManifest) { st.manifested = true; st.gone = true; return { status: 'ok' }; }
        st.state = 6;
        return { status: 'ok' };
      }
      if (setup.value === refuseBlock) { st.state = 10; st.status = 0x0a; return { status: 'ok' }; }
      st.blocks[setup.value] = Uint8Array.from(data);
      st.state = 4; pending = busy;
      return { status: 'ok' };
    },
  };
  return { usb, st };
}
