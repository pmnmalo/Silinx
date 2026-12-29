// Silinx HTTP server: the folders outside web/ it serves (core/, the packages' sources, the vendor packages, the
// downloaded firmware), moved as they were from createApp (server/server.js, #6341).
import express from 'express';
import path from 'node:path';
import { importMapPackages } from './import-map.js';

/** The CSP of every file but the scripts served from outside web/ (#4172): nothing runs in it as a page, nothing loads. */
export const ASSET_CSP = "default-src 'none'; sandbox";
// (a document a browser would show: not one of the app's assets)
const ASSET_DOCUMENT = /\.(x?html?|svg|xml|xsl|pdf)$/i;
const decodedPath = req => { try { return decodeURIComponent(req.path); } catch { return req.path; } };
// a downloaded file kept in Silinx's folder (~/.silinx/…, #7545): sent from its folder as the root, as res.sendFile of the
// whole path refuses a path with a dot-folder in it (send's dotfiles: 'ignore', a 404)
const sendKept = (res, file) => res.sendFile(path.basename(file), { root: path.dirname(file) });

/** A package's folder served (asset(dir)'s middleware): the installed package's, else the copy downloaded on first use and
 *  kept (server/nextpnr-ice40-fetch.js ownFolder, #6244); a failed download a 502 that says why, tried again by the next request. */
const keptAsset = (name, asset, vendorError, folder = () => import('./nextpnr-ice40-fetch.js').then(m => m.ownFolder(name, { log: line => console.log(line) }))) => {
  let served = null;
  return (req, res, next) => (served ||= folder()
    .then(dir => express.Router().use(asset(dir))).catch(e => { served = null; throw e; }))
    .then(router => router(req, res, next), e => vendorError(res, e, /^$/));
};

/** The folders outside web/ served on `app`, `root` the repository's (createApp's, where the code was). */
export function mountAssets(app, root) {
  // the folders outside web/ (the code and the packages it loads, which ship files of their own: a test page, a README)
  // on the page's origin, which holds the token (#4172): what the app loads from them, scripts, WebAssembly and data;
  // no document nor a folder's index, and a CSP that runs nothing on every response but a script's (a worker's script, as
  // ELK's, runs under its response's CSP; a script is never shown as a page: nosniff)
  const asset = dir => [(req, res, next) => (ASSET_DOCUMENT.test(decodedPath(req)) ? res.status(404).end() : next()),
    express.static(dir, { index: false, redirect: false, setHeaders: (res, file) => { if (!/\.m?js$/i.test(file)) res.set('Content-Security-Policy', ASSET_CSP); } })];
  app.use('/core', asset(path.join(root, 'core')));
  // the toolchain's package (silinx-fpga, #1677): its code, which core/'s re-exports import
  app.use('/packages/silinx-fpga/src', asset(path.join(root, 'packages/silinx-fpga/src')));
  // the HDL front end's package (silinx-hdl, #1710): its code, which core/'s re-exports import
  app.use('/packages/silinx-hdl/src', asset(path.join(root, 'packages/silinx-hdl/src')));
  // the PIC24 emulator's package (silinx-pic24, #5480): its code, which a System's PIC24 node imports (#5484)
  // (its .js files only: what the page imports, nothing else of the folder)
  app.use('/packages/silinx-pic24/src', (req, res, next) => (/^(?!.*\.\.)\/[\w./-]+\.js$/.test(decodedPath(req)) ? next() : res.status(404).end()), asset(path.join(root, 'packages/silinx-pic24/src')));
  // the MSP430 emulator's package (silinx-msp430, #6648): its code, which a System's MSP430 node imports; its .js files only
  app.use('/packages/silinx-msp430/src', (req, res, next) => (/^(?!.*\.\.)\/[\w./-]+\.js$/.test(decodedPath(req)) ? next() : res.status(404).end()), asset(path.join(root, 'packages/silinx-msp430/src')));
  // the Cortex-M emulator's package (silinx-cortexm, #6647): its code, which a System's STM32 node imports; its .js files only
  app.use('/packages/silinx-cortexm/src', (req, res, next) => (/^(?!.*\.\.)\/[\w./-]+\.js$/.test(decodedPath(req)) ? next() : res.status(404).end()), asset(path.join(root, 'packages/silinx-cortexm/src')));
  // the RISC-V emulator's package (silinx-riscv, #9232): its code, which a System's ESP32-C3 node imports; its .js files only
  app.use('/packages/silinx-riscv/src', (req, res, next) => (/^(?!.*\.\.)\/[\w./-]+\.js$/.test(decodedPath(req)) ? next() : res.status(404).end()), asset(path.join(root, 'packages/silinx-riscv/src')));
  // the Cortex-A9 emulator's package (silinx-cortexa, #4690): its code, which a System's Zynq PS imports; its .js files only
  app.use('/packages/silinx-cortexa/src', (req, res, next) => (/^(?!.*\.\.)\/[\w./-]+\.js$/.test(decodedPath(req)) ? next() : res.status(404).end()), asset(path.join(root, 'packages/silinx-cortexa/src')));
  // Arduino's avr-gcc's driver (@silinx/avr-gcc, #5934): its .js files only, the browser edition's sketch build (its tools,
  // the package's dist/, downloaded by the page from npm's registry: web/js/avr-gcc-browser.js)
  app.use('/packages/silinx-avr-gcc/src', (req, res, next) => (/^(?!.*\.\.)\/[\w./-]+\.js$/.test(decodedPath(req)) ? next() : res.status(404).end()), asset(path.join(root, 'packages/silinx-avr-gcc/src')));
  // TI's msp430-elf-gcc's driver (@silinx/msp430-gcc, #6648): its .js files only, the browser edition's LaunchPads' build
  // (its tools downloaded by the page from npm's registry: web/js/msp430-gcc-browser.js)
  app.use('/packages/silinx-msp430-gcc/src', (req, res, next) => (/^(?!.*\.\.)\/[\w./-]+\.js$/.test(decodedPath(req)) ? next() : res.status(404).end()), asset(path.join(root, 'packages/silinx-msp430-gcc/src')));
  // the PIC32s' GCC's driver (@silinx/mips-gcc, #11103), the same way (its tools: web/js/mips-gcc-browser.js)
  app.use('/packages/silinx-mips-gcc/src', (req, res, next) => (/^(?!.*\.\.)\/[\w./-]+\.js$/.test(decodedPath(req)) ? next() : res.status(404).end()), asset(path.join(root, 'packages/silinx-mips-gcc/src')));
  // Silinx's XC16's driver (@silinx/xc16, #7813): its .js files only, the browser edition's PIC24 C build (its tools
  // downloaded by the page from npm's registry: web/js/xc16-worker.js)
  app.use('/packages/silinx-xc16/src', (req, res, next) => (/^(?!.*\.\.)\/[\w./-]+\.js$/.test(decodedPath(req)) ? next() : res.status(404).end()), asset(path.join(root, 'packages/silinx-xc16/src')));
  app.use('/vendor/elk', asset(path.join(root, 'node_modules/elkjs/lib')));
  // the editor's ES modules (CodeMirror 6): the packages the import map of web/index.html names, only
  // (avr8js's ES modules import each other with no extension, './cpu/cpu', '..': resolved as a bundler does, the Systems
  // System's AVR, #4701)
  app.use('/vendor/npm/avr8js/dist/esm', (req, res, next) => {
    const p = decodedPath(req);
    if (!/\.\w+$/.test(p)) req.url = p.endsWith('/') ? `${p}index.js` : `${p}.js`;
    next();
  });
  for (const pkg of importMapPackages()) {
    app.use(`/vendor/npm/${pkg}`, asset(path.join(root, 'node_modules', pkg)));
  }
  // a downloaded file's route that failed (#5721-#5724): a name not served a 404 that does not repeat it, a download that
  // failed its reason, as JSON (never the request's words in a page: CodeQL's reflected XSS)
  const vendorError = (res, e, notServed) => (notServed.test(e.message) ? res.status(404).json({ error: 'no such file' }) : res.status(502).json({ error: e.message }));
  // a route that may download on its first request (#6920): another site's page (an image or a script it names, its
  // Sec-Fetch-Site) never starts one, as the API refuses it (server/server.js)
  const ownSite = (req, res, next) => (['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']) ? res.status(403).json({ error: 'cross-site request refused' }) : next());
  // a Pico's firmware (#5494): MicroPython's .uf2 and the RP2040's bootrom, downloaded once by the local server
  // (server/rp2040-firmware.js), not shipped
  app.get('/vendor/rp2040/:file', ownSite, async (req, res) => {
    const { rp2040Path } = await import('./rp2040-firmware.js');
    try { sendKept(res, await rp2040Path(req.params.file)); } catch (e) { vendorError(res, e, /^no RP2040 firmware file/); }
  });
  // Accellera's UVM library (#8665): its tarball, downloaded once by the local server (server/uvm-lib.js), not shipped
  app.get('/vendor/uvm/:file', ownSite, async (req, res) => {
    const { uvmTarballPath } = await import('./uvm-lib.js');
    const { UVM_TARBALL } = await import('../core/uvm-lib.js');
    if (req.params.file !== UVM_TARBALL.file) return res.status(404).json({ error: 'no such file' });   // (not repeated, #6341)
    try { sendKept(res, await uvmTarballPath()); } catch (e) { vendorError(res, e, /^$/); }
  });
  // (the micro:bit's MicroPython, #6646: server/microbit-firmware.js, not shipped)
  app.get('/vendor/microbit/:file', ownSite, async (req, res) => {
    const { microbitFirmwarePath } = await import('./microbit-firmware.js');
    try { sendKept(res, await microbitFirmwarePath(req.params.file)); } catch (e) { vendorError(res, e, /^no micro:bit firmware file/); }
  });
  // Silinx's MicroPython build for an ESP32 node's JSPI back end (#5658, server/micropython-jspi.js): downloaded once,
  // not shipped
  app.get('/vendor/micropython-jspi/:file', ownSite, async (req, res) => {
    const { micropythonJspiPath } = await import('./micropython-jspi.js');
    try { sendKept(res, await micropythonJspiPath(req.params.file)); } catch (e) { vendorError(res, e, /^no file /); }
  });
  // MicroPython's WebAssembly port (#5495): an ESP32 node's engine, its settrace build, in its Worker (web/js/esp32-worker.js)
  app.use('/vendor/micropython-wasm', asset(path.join(root, 'node_modules/@micropython/micropython-webassembly-pyscript')));
  // Yosys compiled to WebAssembly (YoWASP): the open synthesis runs in the browser (web/js/yosys-worker.js)
  app.use('/vendor/yowasp-yosys', asset(path.join(root, 'node_modules/@yowasp/yosys')));
  // nextpnr in WebAssembly, its chip databases beside its bundle (the browser edition's nextpnr engine, #2136)
  app.use('/vendor/nextpnr-spartan', asset(path.join(root, 'node_modules/@silinx/nextpnr-himbaechel-spartan3e')));
  // (the Spartan-6's, #2288)
  // (installed, else the copy this server keeps, downloaded on the first request: the release zip leaves them out, #6244)
  app.use('/vendor/nextpnr-spartan6', ownSite, keptAsset('@silinx/nextpnr-himbaechel-spartan6', asset, vendorError));
  app.use('/vendor/nextpnr-xc7', ownSite, keptAsset('@silinx/nextpnr-himbaechel-xc7', asset, vendorError));   // (the 7-series', #3143)
  // (the iCE40's nextpnr and icepack, when installed: not in the release zip, #2295)
  app.use('/vendor/nextpnr-ice40', asset(path.join(root, 'node_modules/@yowasp/nextpnr-ice40')));
  // (clang and lld: a Zynq's PS programs in the browser edition, #5904, an STM32's and a Pico's Try it of a function here,
  // #9603: installed, else the copy this server keeps for its own builds)
  app.use('/vendor/clang-arm', ownSite, keptAsset('@silinx/clang-arm', asset, vendorError, () => import('./clang-arm.js').then(m => m.clangArmPackage({ log: line => console.log(line) }))));
  // (the same for the RISC-V, an ESP32-C3's C, #9232)
  app.use('/vendor/clang-riscv', ownSite, keptAsset('@silinx/clang-riscv', asset, vendorError, () => import('./clang-riscv.js').then(m => m.clangRiscvPackage({ log: line => console.log(line) }))));
  app.use('/vendor/nextpnr-ecp5', asset(path.join(root, 'node_modules/@yowasp/nextpnr-ecp5')));   // (the ECP5's, #2302)
  app.use('/vendor/nextpnr-himbaechel-gowin', asset(path.join(root, 'node_modules/@yowasp/nextpnr-himbaechel-gowin')));   // (the Gowin's, #2303)
  app.use('/vendor/nextpnr-himbaechel-gatemate', asset(path.join(root, 'node_modules/@yowasp/nextpnr-himbaechel-gatemate')));   // (the GateMate's, #2431)
  app.use('/vendor/nextpnr-machxo2', asset(path.join(root, 'node_modules/@yowasp/nextpnr-machxo2')));   // (the MachXO2's and MachXO3's, #6184)
  app.use('/vendor/nextpnr-nexus', asset(path.join(root, 'node_modules/@yowasp/nextpnr-nexus')));   // (the CrossLink-NX's and Certus-NX's, #9212)
  app.use('/vendor/nextpnr-mistral', asset(path.join(root, 'node_modules/@silinx/nextpnr-mistral')));   // (the Cyclone V's, #5377)
}
