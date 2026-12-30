// Standalone (server-less) backend: same interface as api.js. Used by the single-file build
// (dist/Silinx.html, on GitHub Pages). The projects are kept in the browser's localStorage, or,
// in Chrome / Edge, in a folder on the disk that the user picks (File ▸ Open Workspace Folder…: the
// File System Access API), each project a normal project folder in the full application's format
// (web/js/project-store.js: one storage layer for both).
// Implement Design / Generate Programming File run the Silinx toolchain in the browser
// (web/js/open-flow-browser.js: no server, no Xilinx tool); the build's files are kept in memory
// (they are too large for localStorage; in a workspace folder they are also written into the
// project's build/ folder, as the full application does, with build/reports.json and the FPGA
// view's model: read back from there after a reload) and the bitstream is downloaded. Configure
// Target Device programs the FPGA of a Digilent board over WebUSB (core/adept.js; Chrome / Edge),
// and its Platform Flash (core/xcf.js).
import { keptCaptures } from '../../core/capture-settings.js';
import { getDeviceDb, findPart, findBoard } from '../../core/devices.js';
import { withoutSerials } from '../../core/usb-id.js';
import { vendorFlashText } from '../../core/vendor-flash.js';
import { iseOnlyDevice, iseOnlyMessage } from '../../core/family-profile.js';
import { DESIGN_ONLY_MESSAGES, builtTop, noDevice, psTopped } from '../../core/project-devices.js';
import { BENCH_PATH } from '../../core/bench-doc.js';
import { resourcesOf, openOnlyDevice, experimentalDevice, vivadoDevice, openFlowDevice, noFlowMessage, noOpenFlowMessage, MODEL_VERSION } from '../../packages/silinx-fpga/src/parts.js';
import { psOfBoard } from '../../core/zynq-ps.js';
import { exportCSources, exportXise, importXise, importIseSchematics, iseModuleSymbols, exportIseSchematics, iseSvWarnings } from '../../core/xise.js';
import EXAMPLES from 'silinx-examples';
import { isCSource } from '../../core/view-hdl.js';
import { loadCHdl, needsCHdl } from '../../core/c-hdl-lazy.js';
import { orderExamples, exampleName } from '../../core/examples.js';
import { createZip, browserCodec, textOf } from '../../core/zip.js';
import { GATE_LIMITS, gateEntries, gateMessages, gateZip } from '../../core/import-gate.js';
import { isTrusted, markUntrusted, untrustedMessage } from '../../core/trust.js';
import { ownTexts, rewriteOf } from '../../core/text-tag.js';
import { revisionedSaves } from '../../core/project-desc-merge.js';
import { ANCESTOR_FILE, giveCopy, originOf, receivedCopy, snapshotText } from '../../core/project-rev.js';
import { localSnapshots } from './snapshots-local.js';
import { localNotes } from './notes-local.js';
import { readStoreWhole } from './whole-local.js';
import { runBrowserFlow, browserOpenStatus } from './open-flow-browser.js';
import { localPsProgram } from './api-local-ps.js';
import { localNodeImplement, localNodeReports, localNodeView } from './api-local-device.js';
import { ADEPT_FILTERS, ADEPT_VENDOR, bitHeader } from '../../core/adept.js';
import { grantedBoard, notDrivenText, programUsb, scanUsb, usbSerial, usbTarget } from '../../core/usb-program.js';
import { adeptLink, runCapture, captureRecord, captureLinkError } from '../../core/ila-link.js';
import { promAdept, PROM_OPS } from '../../core/xcf.js';
import { noWebUsb, usbError } from '../../core/webusb-support.js';
import { browserGit } from './git-browser.js';
import { SILINX_ONLY } from '../../core/project-software.js';
import { renamedMessage, versionsNotMoved } from '../../core/project-rename.js';
import { versionsNotDeleted } from '../../core/project-delete.js';
import { defaultUcf } from '../../core/import-source.js';
import { backupKey, backupRecord, sawProject, recordProjectBackup, moveProjectBackup, forgetProjectBackup } from './backup-record.js';
import { bitMadeTime, FIXED_BIT_TIME } from '../../core/bit-time.js';
import { browserStore, folderStore, projectOps, copyProjects, emptyProjectJson, projectFromZip, bundleEntries, safePath, saveBuildResults, readBuildResults, removeOldOutputs, BUILD_VIEW, DEV_SITE } from './project-store.js';

const fail = msg => { throw new Error(msg); };

// ---- the project storage in use: the browser's storage, or a folder on the disk (Chrome / Edge)
const browser = browserStore();
let store = browser;
// a project's snapshots (#4205): this storage's, in localStorage
const snapshotsOf = name => localSnapshots(() => globalThis.localStorage, `${store.kind}:${store.label || ''}`, name);
// Merge Contribution…'s modules and storage (#4206), loaded when first used; a contribution's zip (a Blob) through the
// import gate
async function mergeOf() {
  const [apply, { contributionOf }, { localMergeStorage }] = await Promise.all([import('../../core/merge-apply.js'), import('../../core/project-merge.js'), import('./merge-local.js')]);
  const contribution = async zip => {
    if (zip.size > GATE_LIMITS.maxArchive) fail(`the zip is larger than ${GATE_LIMITS.maxArchive >> 20} MB, the most a merge takes`);
    let gated;
    try { gated = await gateZip(new Uint8Array(await zip.arrayBuffer()), browserCodec()); } catch (e) { fail(e.message); }
    return contributionOf(gated);
  };
  return { apply, contribution, storage: localMergeStorage({ store: () => store, ops, snapshots: snapshotsOf }) };
}
// a copy given out of a project (core/project-rev.js giveCopy): its id written when it had none, its snapshot kept
async function giveCopyLocal(name, p) {
  const o = originOf(p.json);
  const c = await giveCopy(p.json, p.files, { kept: o ? await snapshotsOf(name).read(o.rev) : null });
  if (c.changed) await store.saveJson(name, c.base);
  if (c.keep) snapshotsOf(name).save(c.snapshot);
  return c;
}
// (a new project from an example; not from a test design, not offered by New Project: #5108)
// (a version before a document's first save in a newer format, #5906)
// (a single device's project of before moved into its device's folder as it opens, #7013, always: one layout, #7925)
const ops = projectOps(() => store, EXAMPLES, { notes: localNotes(() => globalThis.localStorage, () => `${store.kind}:${store.label || ''}`),
  beforeMigrate: (name, { json } = {}) => versionsOf().then(v => v.save(name, { reason: 'before-migrate', json })),
  keepParts: name => keepPartsOf(name),
  say: line => globalThis.dispatchEvent?.(new CustomEvent('silinx-said', { detail: [line] })),   // (as web/js/api.js's, #10853)
  devicesMovable: async (name, moves) => (await import('./api-local-moves.js')).movable(name, moves, [...jobs.values()]),
  devicesMoved: async (name, moves) => (await import('./api-local-moves.js')).devicesMoved(name, moves, { store, build: builds.get(name), captures: sessionCaptures, serials: { read: localBoardSerials, write: setLocalBoardSerials } }) });
// (a project's description written over the revision the page read only, as the server edition's, #4726)
const saves = revisionedSaves((name, body, etag) => own.send((async () => { const saved = await ops.saveProject(name, body, { ifMatch: etag }); own.rewrote(name, 'bench.circ.json', rewriteOf(saved)); return { saved, etag: ops.etagOf(saved) }; })(), name, 'bench.circ.json'));
const own = ownTexts();   // (what this page wrote last, #9328)
// the projects' versions (#5740: web/js/versions-local.js, loaded when first used; a write's automatic version too)
let versionsMod = null;
const versionsOf = async () => (versionsMod ||= (await import('./versions-local.js')).localVersions({ store: () => store, ops, snapshots: snapshotsOf }));
// a change of a project's versions once the project itself is renamed or deleted: {}, or { warning } when their storage
// refuses it (full, blocked), for the page to say (#10557)
const versionsSaid = async (change, said) => { try { await change(await versionsOf()); return {}; } catch (e) { return { warning: said(e?.message || String(e), e) }; } };
const changedProject = (name, r) => { versionsOf().then(v => v.changed(name)).catch(() => {}); return r; };
// (read as the project is: a single device's settings from its bench's part, #7191: core/device-settings.js through the store's
// operations)
const projectJson = async name => (await ops.load(name)).json;
// the devices' default languages kept in this browser (#7192: the server's config.json's `languages`), as stored (normalised
// where they are used: core/device-languages.js)
const LANGUAGES_KEY = 'silinx.deviceLanguages';
const localLanguages = () => { try { return JSON.parse(localStorage.getItem(LANGUAGES_KEY) || 'null'); } catch { return null; } };
// the logic analyzer's captures of this session (#3176), by project: { its file (a device alone's build/capture.json, a bench's
// device's build/nodes/<id>/capture.json, #11281): its text }
const sessionCaptures = keptCaptures();

// the workspace folder's handle, remembered in IndexedDB between visits (a test replaces this with
// window.SILINX_WORKSPACE_HANDLES = { load, save }: a fake folder cannot be stored in IndexedDB)
const PREF = DEV_SITE ? 'silinx.dev.standalone.storage' : 'silinx.standalone.storage';   // 'folder': the folder is the storage in use
const IDB = { db: DEV_SITE ? 'silinx-dev-standalone' : 'silinx-standalone', store: 'handles', key: 'workspace' };
function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(IDB.db, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(IDB.store);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(IDB.store, mode);
      const r = fn(tx.objectStore(IDB.store));
      tx.oncomplete = () => { open.result.close(); resolve(r?.result); };
      tx.onerror = () => { open.result.close(); reject(tx.error); };
    };
  });
}
const handles = () => globalThis.SILINX_WORKSPACE_HANDLES || {
  load: () => idb('readonly', s => s.get(IDB.key)),
  save: h => idb('readwrite', s => s.put(h, IDB.key)),
};
function pref(v) {
  try {
    if (v === undefined) return localStorage.getItem(PREF);
    if (v) localStorage.setItem(PREF, v); else localStorage.removeItem(PREF);
  } catch { /* ignore */ }
  return null;
}
const FOLDER_UNSUPPORTED = 'This browser cannot give a page a folder on the disk (File System Access API: Chrome or Edge); the projects are kept in the browser\'s storage';
let remembered = null;   // the folder's handle remembered from a previous visit / the one in use
let folderForgotten = false;   // the folder was the storage in use, its handle not remembered any more (#9997)
let needsPermission = false;   // the browser asks for the permission again (a click: Reopen <folder>)
// (#4656: Chrome may answer a remembered folder's queryPermission seconds late, or not at all: the start-up waits this long at
// most, the folder needing the permission meanwhile; `late` resolves its answer when it comes: true, granted)
const PERMISSION_WAIT = 1500;
let late = null, permissionPending = false;
const answer = (asked, wait) => Promise.race([asked, new Promise(ok => setTimeout(() => ok('late'), wait))]);
const folderSupported = () => typeof globalThis.showDirectoryPicker === 'function';
function use(next) {
  store = next;
  saves.clear();
  builds.clear();   // the builds belong to the projects of the storage left
}
const storageInfo = () => ({
  kind: store.kind, folder: store.kind === 'folder' ? store.label : null,
  remembered: remembered?.name || null, needsPermission, permissionPending, ...(folderForgotten ? { folderForgotten } : {}), supported: folderSupported(), unsupportedReason: FOLDER_UNSUPPORTED,
});
async function useFolder(handle) {
  use(folderStore(handle));
  remembered = handle; needsPermission = false; folderForgotten = false;
  pref('folder');
  try { await handles().save(handle); } catch { /* not remembered: picked again on the next visit */ }
  return storageInfo();
}
const READWRITE = { mode: 'readwrite' };

// ---- jobs: the Silinx toolchain's runs in the browser, and the operations that need the server
const jobs = new Map();
let jobSeq = 0;
/** The jobs kept: the running ones and the last finished ones (a finished job's download, a blob
 *  URL, is released with it). */
const KEEP_JOBS = 20;
function addJob(job) {
  jobs.set(job.id, job);
  const done = [...jobs.values()].filter(j => j.status !== 'running');
  for (const j of done.slice(0, Math.max(0, done.length - KEEP_JOBS))) {
    if (j.download?.url) URL.revokeObjectURL(j.download.url);
    jobs.delete(j.id);
  }
  return job;
}
function fakeJob(kind, lines, status = 'error', error) {
  const id = `local-${++jobSeq}`;
  addJob({ id, kind, status, lines, next: lines.length, error });
  return { job: id };
}
// the board's Digilent USB, or an iCE40 board's FTDI (#2298): the user chooses it once; the browser remembers the permission.
// Chrome shows its chooser only right after a click (a user activation): the click asks for the board itself, before any
// await (usbPick, #4593), and the job takes the device it chose; the devices granted before are kept here, since a click
// cannot wait for getDevices().
let granted = [];
let picked = null;   // the chooser the last click opened: { vendor, filters, device: a promise }
// (an Adept's serial number read ahead too, for a click's grantedBoard: its USB descriptor has none, #8482)
const refreshGranted = () => globalThis.navigator?.usb?.getDevices?.().then(d => { granted = d; return Promise.all(d.map(usbSerial)); }).catch(() => {});
if (globalThis.navigator?.usb?.addEventListener) {
  for (const ev of ['connect', 'disconnect']) globalThis.navigator.usb.addEventListener(ev, refreshGranted);
}
refreshGranted();
// (a device granted before, of the filters' vendor and product: the FTDI boards share a vendor, #2298)
const fits = (vendor, filters) => d => d.vendorId === vendor && filters.some(f => f.vendorId === d.vendorId && (f.productId == null || f.productId === d.productId));
const sameTarget = (a, vendor, filters) => a && a.vendor === vendor && JSON.stringify(a.filters) === JSON.stringify(filters);
/** At a click, before any await (#4593): the board's USB asked for now, when no device granted before fits; op and file as
 *  core/usb-program.js usbTarget's. Synchronous: it only opens the browser's chooser, whose choice the job takes; whether it did. */
function usbPick({ board, device = null, file = '', op = 'program', serial = null, ask = false, boards = null } = {}) {
  picked = null;
  const usb = globalThis.navigator?.usb, t = usb && usbTarget({ board: findBoard(board), device, file, op });
  // (its board stored by Identify, or the only one this browser may use: no chooser; else the chooser, never another board
  // taken silently, #8232)
  // (`ask`: which board is the device's is not known, #11362: the chooser always)
  // (`boards`: those another device of the run has are not this one's, #11752)
  const fit = fits(t?.vendor, t?.filters);
  if (!t || (!ask && grantedBoard(granted, d => fit(d) && (serial || !boards?.has(d)), serial))) return false;
  let request;
  try { request = Promise.resolve(usb.requestDevice({ filters: t.filters })); } catch (e) { request = Promise.reject(e); }
  picked = { ...t, device: request.then(d => { refreshGranted(); return d; }) };
  picked.device.catch(() => {});   // (read by the job; a click that ends before it, unread)
  return true;
}
async function adeptDevice(vendor = ADEPT_VENDOR, filters = ADEPT_FILTERS, serial = null, log = () => {}, ask = false, boards = null) {
  const usb = globalThis.navigator?.usb;
  if (!usb) fail(noWebUsb());
  const pick = sameTarget(picked, vendor, filters) ? picked : null;
  picked = null;
  let known;
  try {
    // (the device's board stored by Identify, or the only one this browser may use: taken without asking, #8232)
    known = (await usb.getDevices()).filter(fits(vendor, filters)).filter(d => serial || !boards?.has(d));
    await Promise.all(known.map(usbSerial));   // (an Adept's serial number read before the job opens it, #8482)
    const own = ask ? null : grantedBoard(known, () => true, serial);
    if (own) return own;
    if (serial) log(`Its board (serial ${serial}) is not among the boards this browser may use: the one chosen in the browser's list is programmed.`);
    if (pick) return await pick.device;
    if (!known.length || ask) return await usb.requestDevice({ filters });
  } catch (e) { fail(usbError(e)); }
  // (another board of its kind, or several: never taken silently, #8232)
  fail(serial ? `its board (serial ${serial}) is not among the boards this browser may use: program it again and choose it in the browser's list, or Identify… which board is which`
    : `${known.length} boards of its kind this browser may use: program it again and choose one in the browser's list, or Identify… which board is which`);
}
// what refuses programming before the file is read (#4592): a browser with no WebUSB (Firefox, Safari, an iPad) said
// first, then an untrusted project's refusal (#2830: its Trust Project button, which the project needs in Chrome or
// Edge too); a trusted project in such a browser told at once, not after its bitstream is asked for
function refuseFirst(log, project, pj, what) {
  const why = noWebUsb();
  if (project && !isTrusted(pj)) { if (why) log(`ERROR: ${why}`); fail(untrustedMessage(project, what, pj)); }
  if (why) fail(why);
}
// a job that talks to the board: its log lines, then ok or the error (run(log, job))
function usbJob(kind, run) {
  const id = `local-${++jobSeq}`;
  const job = addJob({ id, kind, status: 'running', lines: [], next: 0, error: null, result: null });
  const push = l => { job.lines.push(l); job.next = job.lines.length; };
  run(push, job).then(result => { job.result = result; job.status = 'ok'; })
    .catch(e => { const m = e.message.replace(/^(Adept|FTDI) USB: /, ''); push(`ERROR: ${m}`); job.status = 'error'; job.error = m; });
  return { job: id };
}
// the bitstream: this session's build, else (a workspace folder) the one in the project's build/
async function bitOf(project, bitfile) {
  const b = builds.get(project)?.files[bitfile];
  if (b instanceof Uint8Array) return b;
  if (!project || !bitfile) return null;
  try { return await store.readBinary(project, bitfile); } catch { return null; }
}
// the build of each project (this session only): { files: { 'build/…': text | bytes }, report, view }
const builds = new Map();
// none in this session: in a workspace folder, the one of an earlier visit, read back from the
// project's build/ folder (build/reports.json, build/open/fpga-view.json; as the full application)
async function savedBuild(name) {
  if (builds.get(name)?.report || store.kind !== 'folder') return builds.get(name) || null;
  const r = await readBuildResults(store, name, { modelVersion: MODEL_VERSION });
  if (!r.report) return null;
  const b = buildOf(name);
  if (!b.report) { b.report = r.report; b.view ||= r.view; }
  return b;
}
// a file of the build (text or bytes; undefined: none): this session's, else (a workspace folder)
// the one in the project's build/ folder (a reload: the pins file, the netlist, the reports)
async function buildFileOf(name, path) {
  const t = builds.get(name)?.files[path];
  if (t !== undefined || store.kind !== 'folder' || !/^build\//.test(path || '')) return t;
  return (await store.readBinary(name, path).catch(() => null)) ?? undefined;
}
const buildOf = name => { if (!builds.has(name)) builds.set(name, { files: {}, report: null, view: null }); return builds.get(name); };
// an FPGA device of the bench implemented here (#7984: web/js/api-local-device.js), its outputs in this session's build
const benchBuilds = { load: name => ops.load(name), sources: name => ops.sources(name), addJob, jobId: () => `local-${++jobSeq}`, buildOf,
  folder: () => (store.kind === 'folder' ? store : null), writeFile: (name, path, text) => ops.writeFile(name, path, text),
  reportsOf: (pj, r) => reportsOf(pj, r), resources: device => (findPart(device?.part) ? resourcesOf(findPart(device.part), device.package) : null) };
const nodeImplement = localNodeImplement(benchBuilds);
// a Zynq device alone on its bench: the record of what it was built from (#4692: web/js/api-local-lone.js), null for another project
const loneHere = async (name, p = null) => (await import('./api-local-lone.js')).loneBuildRecord(name, { load: async n => p ?? ops.load(n), buildOf, buildFile: buildFileOf, folder: () => (store.kind === 'folder' ? store : null) });
// a Zynq device's bitstream's entry: a lone one's own, or its bench's build plan's
const bitEntryOf = async (name, id) => await (await loneHere(name))?.entry() ?? (await api.buildPlan(name)).nodes.find(e => e.id === id);
// the bench's build plan and Build All (#7988: web/js/api-local-build.js, loaded with the first of them)
let buildingAll = null;
const buildAllHere = () => (buildingAll ||= import('./api-local-build.js').then(m => m.localBuildAll({ device: benchBuilds, readFile: (name, path) => api.readFile(name, path),
  writeFile: (...a) => api.writeFile(...a), buildFile: (name, path) => buildFileOf(name, path),
  running: name => [...jobs.values()].find(j => j.status === 'running' && ['build', 'implement'].includes(j.kind) && j.project?.toLowerCase() === name.toLowerCase()) ?? null })));
// the simulation models of the earlier runs that this one did not make, while their files are in the build (#625:
// a run's report has only its own; the full application finds them by their files): the models kept
function keepModels(rep, earlier, b) {
  if (!earlier?.simModels || earlier.top !== rep.top) return rep;
  for (const [step, m] of Object.entries(earlier.simModels)) {
    if (!rep.simModels[step] && (store.kind === 'folder' || b.files[m.path] !== undefined)) rep.simModels[step] = m;
  }
  return rep;
}
// build/reports.json's shape (server/open-flow.js openReports) from the flow's report
function reportsOf(pj, r) {
  const out = { generatedAt: new Date().toISOString(), top: pj.top, device: pj.device || null, source: 'open', synthesis: r.synthesis, map: r.map, par: r.par, timing: r.timing, capture: r.capture,
    // (its header's date the Silinx toolchain's fixed one: when it was made, now, #7538)
    bit: r.bit ? { ...r.bit, mtime: new Date().toISOString(), header: { design: `${pj.top}.ncd`, part: `${String(pj.device.part).replace(/^xc/i, '')}${pj.device.package}`, ...FIXED_BIT_TIME } } : undefined,
    prom: r.prom, pinsUcf: r.pinsUcf, simModels: r.simModels || {}, files: r.files || {} };
  out.summary = { synthesized: !!out.synthesis, mapped: !!out.map, routed: out.par ? out.par.routed : null, timingMet: out.timing ? out.timing.met : null,
    maxFreqMHz: out.timing?.maxFreqMHz ?? null, utilization: out.map?.summary || null, bitstream: !!out.bit };
  return out;
}

// an ISE project (.xise + its files) as a Silinx project: { json, files, warnings } (not stored)
function xiseProject(name, xise, files = {}) {
  const parsed = importXise(xise);
  const lookup = path => files[path] ?? files[path.split('/').pop()];
  const json = emptyProjectJson(name);
  const pfiles = {};
  // a path of the .xise that would leave the project (absolute, '..', a drive): its name alone, in dir
  const safe = (f, dir) => safePath(f) ?? `${dir}/${f.split(/[\\/]/).pop()}`;
  const out = [];
  const sources = {};
  for (const f of parsed.files) {
    const target = safe(f.path, f.role === 'sim' ? 'sim' : 'src');
    const text = lookup(f.path);
    if (typeof text === 'string') { pfiles[target] = text; sources[target] = text; }
    out.push({ path: target, lang: f.lang, role: f.role });
  }
  const warnings = [...parsed.warnings];
  if (parsed.schematics.length) {
    const schFiles = {}, roles = {};
    for (const x of parsed.schematics) {
      const target = safe(x.path, x.role === 'sim' ? 'sim' : 'src');
      const text = lookup(x.path);
      if (typeof text === 'string') { schFiles[target] = text; roles[target] = x.role; }
    }
    const symbols = {};
    for (const [k, v] of Object.entries(files)) if (/\.sym$/i.test(k)) symbols[k.split('/').pop()] = v;
    // (the modules' symbols ISE draws otherwise than Silinx's default: their .sym.json, #3828)
    for (const f of iseModuleSymbols(symbols, sources, k => files[k])) pfiles[f.path] = f.text;
    for (const r of importIseSchematics(schFiles, { sources, symbols, lang: parsed.lang, existing: k => files[k] })) {
      warnings.push(...r.warnings);
      if (!r.json) continue;
      pfiles[r.json] = r.jsonText; pfiles[r.hdl] = r.code;
      if (!out.some(f => f.path === r.hdl)) out.push({ path: r.hdl, lang: r.lang, role: roles[r.sch] || 'design' });
    }
  }
  // (no UCF in the .xise: its default, in the folder its sources share when they are in a device's folder, #7013, #7317)
  let constraints = defaultUcf(out);
  if (parsed.constraints) {
    constraints = safe(parsed.constraints, 'constraints');
    const text = lookup(parsed.constraints);
    if (typeof text === 'string') pfiles[constraints] = text;
  }
  Object.assign(json, { device: parsed.device.part ? parsed.device : json.device, top: parsed.top || '', simTop: parsed.simTop || '', files: out, constraints, impl: { ...json.impl, ...parsed.impl }, ...(parsed.vhdlStandard ? { vhdlStandard: parsed.vhdlStandard } : {}) });
  return { json, files: pfiles, warnings };
}

// the relays a shared project may go through (#3227): the site's, set when it is built (scripts/build-standalone.mjs,
// SILINX_SITE_RELAYS; none by default), its Content-Security-Policy's too
/* global __SILINX_SITE_RELAYS__ */
const SITE_RELAYS = typeof __SILINX_SITE_RELAYS__ !== 'undefined' ? __SILINX_SITE_RELAYS__ : [];

// git through GitHub's REST API (#3196)
const git = browserGit({ store: () => store, ops, keepDeviceParts: name => keepPartsOf(name), prefix: DEV_SITE ? 'silinx.dev.' : 'silinx.' });

// this browser's serial numbers of a project's devices (#8232, server/board-serials.js's in the local server), by project
const SERIALS_KEY = 'silinx.boardSerials';
const allBoardSerials = () => { try { const j = JSON.parse(localStorage.getItem(SERIALS_KEY) || '{}'); return j && typeof j === 'object' ? j : {}; } catch { return {}; } };
const localBoardSerials = name => ({ ...(allBoardSerials()[name] || {}) });
function setLocalBoardSerials(name, own) {
  const all = { ...allBoardSerials(), [name]: own };
  try { localStorage.setItem(SERIALS_KEY, JSON.stringify(all)); } catch { /* storage unavailable */ }
}
// (a project renamed takes them along, one deleted leaves none to another of its name, #11631)
function moveBoardSerials(name, to = null) {
  const { [name]: own, ...rest } = allBoardSerials();
  if (own && name !== to) try { localStorage.setItem(SERIALS_KEY, JSON.stringify(to === null ? rest : { ...rest, [to]: own })); } catch { /* storage unavailable */ }
}
// (each one's by its device's name and its part, #11362)
const boardsHere = () => import('./api-local-boards.js'), boardsAt = { load: name => ops.load(name), read: localBoardSerials, write: setLocalBoardSerials };
const keepPartsOf = async name => (await boardsHere()).keepDeviceParts(name, { ...boardsAt, store, build: builds.get(name) });
const boardsNow = async name => (await boardsHere()).boardsNow(name, boardsAt);

let identifying = null;
const identifyHere = () => (identifying ||= import('./api-local-identify.js').then(m => m.localIdentify({ load: name => ops.load(name),
  serials: boardsNow, job: usbJob, run: o => runBrowserFlow(o), resources: device => (findPart(device?.part) ? resourcesOf(findPart(device.part), device.package) : null) })));

export const api = {
  standalone: true,
  usbPick,
  collabRelays: async () => [...SITE_RELAYS],
  ...git,
  devSite: DEV_SITE,
  // ---- where the projects are kept
  storage: () => storageInfo(),
  // a deleted / replaced project goes to the workspace .trash folder (in the browser's storage: deleted)
  get keepsTrash() { return store.kind === 'folder'; },
  // at start-up: the folder of the previous visit, if it was the storage in use and the browser
  // still gives the permission; otherwise its name for Reopen <folder> (asking needs a click)
  // (the browser's answer waited for `wait` ms at most, #4656: a later one in lateFolderPermission)
  initStorage: async ({ wait = PERMISSION_WAIT } = {}) => {
    let h = null;
    let failed = false;
    try { h = await handles().load(); } catch { failed = true; }
    // (the folder in use no longer remembered: said, #9997, web/js/storage-late.js; once, but when only the read of it failed)
    if (!h && folderSupported() && pref() === 'folder') { folderForgotten = true; if (!failed) pref(null); }
    if (!h || !folderSupported()) return storageInfo();
    remembered = h;
    if (pref() !== 'folder') return storageInfo();
    const asked = Promise.resolve().then(() => h.queryPermission(READWRITE)).catch(() => 'prompt');
    const state = await answer(asked, wait);
    if (state === 'granted') use(folderStore(h));
    else needsPermission = true;
    if (state === 'late') {
      permissionPending = true;
      late = asked.then(s => { permissionPending = false; return s === 'granted'; });
    }
    return storageInfo();
  },
  // the answer the start-up did not wait for (#4656): true when the browser granted it, false when not, undefined when none was late
  lateFolderPermission: () => late || Promise.resolve(undefined),
  // the remembered folder as the storage, its permission granted late (#4656): null when the storage changed meanwhile
  useRememberedFolder: async () => (remembered && needsPermission && store.kind !== 'folder' ? useFolder(remembered) : null),
  // File ▸ Open Workspace Folder…: null when the user cancels the picker
  openWorkspaceFolder: async () => {
    if (!folderSupported()) fail(FOLDER_UNSUPPORTED);
    let h;
    try { h = await globalThis.showDirectoryPicker({ id: 'silinx-workspace', mode: 'readwrite' }); } catch (e) {
      if (e.name === 'AbortError') return null;
      throw e;
    }
    if (await h.queryPermission(READWRITE) !== 'granted' && await h.requestPermission(READWRITE) !== 'granted') fail(`no permission to write in the folder '${h.name}'`);
    return useFolder(h);
  },
  // Reopen <folder> (the Start page): the browser asks for the permission again
  reopenWorkspaceFolder: async () => {
    if (!remembered) fail('no workspace folder to reopen: use File > Open Workspace Folder…');
    // (asked at once, nothing awaited before: the click's activation, #9997; one already granted answers so, with no question)
    if (await remembered.requestPermission(READWRITE) !== 'granted') fail(`no permission to write in the folder '${remembered.name}'`);
    return useFolder(remembered);
  },
  useBrowserStorage: async () => { use(browser); needsPermission = false; pref(null); return storageInfo(); },
  // the projects of the browser's storage into the folder in use ({ copied, skipped: already there })
  copyBrowserProjectsToFolder: async () => {
    if (store.kind !== 'folder') fail('no workspace folder open');
    return copyProjects(browser, store);
  },
  browserProjects: async () => (await browser.list()).filter(j => !j.damaged).map(j => j.name),
  // a project's back-ups (#4971): seen (opened: its first sight kept), its record ({ since, last?, how? }); a commit pushed
  // to GitHub (the browser edition's commit is pushed at once) recorded
  sawProject: name => sawProject(backupKey(store, name)),
  backupOf: name => backupRecord(backupKey(store, name)),
  gitCommit: async (name, message) => { const c = await git.gitCommit(name, message); if (c?.pushed) recordProjectBackup(backupKey(store, name), 'github'); return c; },
  // the projects of the browser's storage deleted from it (moved into the folder, confirmed: #4962)
  deleteBrowserProjects: async names => { for (const n of names) await browser.deleteProject(n); },

  // ---- projects
  // (with where each is kept, as the server's: this browser's storage or the folder opened, its GitHub repository, #4314)
  projects: async () => Promise.all((await ops.list()).map(async p => ({ ...p, stored: store.kind === 'folder' ? 'folder' : 'browser', github: await git.gitRemote(p.name).catch(() => null) }))),
  templates: async () => orderExamples(Object.keys(EXAMPLES)),
  // an example's description and files ({ project, files: { path: text } }, #2826)
  exampleFiles: async given => { const name = exampleName(given); return (Object.hasOwn(EXAMPLES, name) ? { project: structuredClone(EXAMPLES[name].json), files: { ...EXAMPLES[name].files } } : fail(`unknown example '${name}'`)); },
  createProject: p => ops.create(p),
  project: async (name, o) => { const pj = await ops.project(name, o); saves.read(name, ops.etagOf(pj), pj); return pj; },
  saveProject: async (name, pj) => changedProject(name, await saves.save(name, pj)),
  // what another program changes in the project's folder on the disk, as the local server's events (web/js/folder-watch.js);
  // the browser's own storage: nothing to tell
  events: (name, onEvent, signal) => new Promise(done => {
    const stop = signal.aborted ? null : store.watch?.(name, changes => onEvent({ project: name, changes }));
    if (!signal.aborted) onEvent({ project: name, watching: true });
    const end = () => { stop?.(); done(); };
    if (signal.aborted) end(); else signal.addEventListener('abort', end, { once: true });
  }),
  trustProject: name => ops.trustProject(name),
  renameFile: async (name, from, to) => changedProject(name, await ops.renameFile(name, from, to)),
  // (a command's writes as one change, #11544: core/whole-change.js; `tags`: what this page wrote)
  commitChange: async (name, change) => {
    const sent = ops.commitChange(name, change);
    for (const w of change.writes) own.send(sent.then(r => own.note(name, w.path, { tag: r.tags[w.path] })), name, w.path).catch(() => {});
    const r = await sent;
    for (const [path, tag] of Object.entries(r.tags)) own.note(name, path, { tag });
    return changedProject(name, r);
  },
  // (its snapshots too, #4725)
  // (its back-up record too, #4971)
  deleteProject: async name => { const r = await ops.deleteProject(name); await git.gitForget(name); moveBoardSerials(name); snapshotsOf(name).forget(); forgetProjectBackup(backupKey(store, name)); const warning = await versionsSaid(v => v.forget(name), (why, e) => versionsNotDeleted(name, why, e)); return { ...r, ...warning }; },
  // Rename Project… (#4641): its GitHub record, its build and captures of this session, its snapshots (#4725) follow it
  renameProject: async (name, to) => {
    const r = await ops.renameProject(name, to);
    await git.gitMove(name, to);
    snapshotsOf(name).moveTo(to);
    const warning = await versionsSaid(v => v.rename(name, to), why => versionsNotMoved(name, to, why));   // (its versions, #5740)
    moveProjectBackup(backupKey(store, name), backupKey(store, to));   // (#4971)
    if (builds.has(name)) { const v = builds.get(name); builds.delete(name); builds.set(to, v); }
    sessionCaptures.rename(name, to);
    moveBoardSerials(name, to);
    return { ...r, message: renamedMessage(name, to), ...warning };
  },
  // a file of the build (build/…: not among the project's files): this session's, else (a
  // workspace folder) the one in the project's build/ folder
  // (ifAny: null when it is not there, as the server's, #11496)
  readFile: async (name, path, { ifAny = false } = {}) => {
    const captured = sessionCaptures.read(name, path);
    if (captured != null) return captured;
    try { return await own.read(name, path, () => ops.readFile(name, path)); } catch (e) {
      const t = /^build\//.test(path || '') ? await buildFileOf(name, path) : null;
      if (t == null && ifAny && e.status === 404) return null;
      if (t == null) throw e;
      return typeof t === 'string' ? t : new TextDecoder().decode(t);
    }
  },
  // (a firmware's .elf, #5198; a file of the build as readFile's, a Zynq's compiled PS program, #4690)
  readFileBytes: async (name, path) => {
    try { return await ops.readFileBytes(name, path); } catch (e) {
      const t = /^build\//.test(path || '') ? await buildFileOf(name, path) : null;
      if (t == null) throw e;
      return typeof t === 'string' ? new TextEncoder().encode(t) : t;
    }
  },
  writeFile: async (name, path, text, opts = {}) => (/^build\//.test(path) ? ops.writeFile(name, path, text, opts) : changedProject(name, await own.send(ops.writeFile(name, path, text, opts).then(r => own.note(name, path, r)), name, path))),
  ownTag: own.of,
  ownSent: own.sent,
  // (not there: a 404, as the server's route; the user's deletion says it; a command's own of a file it replaces or made, nothing to do: web/js/page-store.js, #9761)
  deleteFile: async (name, path, opts) => changedProject(name, await ops.deleteFile(name, path, { mustExist: true, ...opts })),
  sources: name => own.readAll(name, () => ops.sources(name)),
  devices: async () => getDeviceDb(),
  toolchain: async () => ({
    platform: 'browser', configPath: '(browser edition)',
    config: { mode: 'docker', local: { settings: '' }, docker: { image: '', settings: '' }, ssh: { host: '', user: '', port: 22, remoteDir: '', settings: '' }, legacy: { toolchain: 'silinx', programmer: { tool: '', cable: '' } }, languages: localLanguages() },
    // the Silinx toolchain runs in the browser (Spartan-3E); XST (Xilinx ISE) does not
    ise: { mode: 'silinx', available: true, reason: 'the Silinx toolchain, in the browser (no Xilinx tool)' },
    programmers: {}, helpers: {},
  }),
  // (the devices' default languages, #7192: Settings ▸ Device Languages…, kept in this browser's settings; the rest none here)
  saveToolchain: async (cfg = {}) => {
    if (cfg.languages !== undefined) {
      const { deviceLanguagesError, deviceLanguagesOf } = await import('../../core/device-languages.js');
      const why = deviceLanguagesError(cfg.languages);
      if (why) fail(why);
      try { localStorage.setItem(LANGUAGES_KEY, JSON.stringify(deviceLanguagesOf({ ...localLanguages(), ...cfg.languages }))); } catch { /* storage unavailable */ }
    }
    return api.toolchain();
  },
  openStatus: async name => browserOpenStatus((await projectJson(name)).device || {}),
  buildPlan: async name => (await buildAllHere()).buildPlan(name),   // (the bench's, #7988)
  buildSystem: async (name, node) => (await buildAllHere()).buildSystem(name, node),
  implement: async (name, { steps, synthUpToDate = false, checked = false, node = null } = {}) => {
    // (an FPGA device of the bench, or every one ('*'), #7984: its own build, as the local server's)
    if (node) return nodeImplement(name, { steps, node, checked });
    const p = await ops.load(name);   // (its top and constraints read as the project's, #7191)
    // (a design and simulation project, #3780: no flow, the server's message)
    if (noDevice(p.json)) return fakeJob('implement', [`ERROR: ${DESIGN_ONLY_MESSAGES.flow(name)}`], 'error', DESIGN_ONLY_MESSAGES.flow(name));
    // (the Artix-7's: the Silinx toolchain's 7-series back end, #3143)
    // (an experimental family with no back end here; the Cyclone V's parts of nextpnr-mistral's are the Silinx toolchain's, #5377)
    if (experimentalDevice(p.json.device) && !vivadoDevice(p.json.device) && !openFlowDevice(p.json.device)) return fakeJob('implement', [`ERROR: ${noFlowMessage(p.json.device)}`], 'error', noFlowMessage(p.json.device));
    // (the Kintex-7's, the Spartan-7's but the XC7S50 (#6842): AMD Vivado's alone, on the local server, #3895)
    if (vivadoDevice(p.json.device) && !openFlowDevice(p.json.device)) return fakeJob('implement', [`ERROR: ${noOpenFlowMessage(p.json.device)}`], 'error', noOpenFlowMessage(p.json.device));
    // (an ISE family's the Silinx toolchain does not implement, XST's alone before, #6940)
    if (iseOnlyDevice(p.json.device)) return fakeJob('implement', [`ERROR: ${iseOnlyMessage(p.json.device)}`], 'error', iseOnlyMessage(p.json.device));
    const id = `local-${++jobSeq}`;
    const job = addJob({ id, kind: 'implement', status: 'running', lines: [], next: 0, error: null });
    // Stop (cancelJob): the flow's worker is terminated, nothing of the run is written after it
    const ctl = new AbortController();
    job.cancel = () => ctl.abort();
    // (the synthesis up to date, #280: what the last run's report said about it)
    const earlier = (await savedBuild(name))?.report || null;
    const upToDate = synthUpToDate && !psTopped(p.json);   // (a lone Zynq's top is written at each build, #9683)
    const before = upToDate ? earlier : null;
    const b = buildOf(name);
    const push = l => { job.lines.push(l); job.next = job.lines.length; };
    // the outputs of a previous run no longer match the design (a failure must not leave a bitstream)
    for (const k of Object.keys(b.files)) if (/^build\/[^/]+(\.bit|\.bin|\.fs|_pins\.ucf)$|^build\/open\/(placed|routed)\.xdl$|^build\/open\/timing\.txt$/.test(k)) delete b.files[k];
    b.view = null;
    // a workspace folder: the build's files also go into the project's build/ folder
    const folder = store.kind === 'folder' ? store : null;
    const writes = [];
    const out = builtTop(p.json);
    if (folder) await removeOldOutputs(folder, name, [...(out ? ['.bit', '.bin', '.fs', '.rbf', '_pins.ucf'].map(x => `build/${out}${x}`) : []), BUILD_VIEW], push);
    let reported = false;
    let json = p.json;
    const files = { ...p.files };
    // (a lone Zynq device's PL top, its register map's or its EMIO lines', as the local server's, #9683)
    const lone = !psTopped(json) ? null : (async () => (await import('../../core/zynq-pl-build.js')).loneBuild(json, { benchText: files[BENCH_PATH] ?? '', files: Object.keys(files), steps,
      ports: async () => (await import('./api-local-device.js')).portsOf({ module: json.top }, await ops.sources(name)), read: async f => files[f] ?? '' }))();
    // (what it is built from, for its boot image, #4692)
    const record = !upToDate && psOfBoard(p.json.board, p.json.boardVariant) ? await loneHere(name, p) : null;
    await record?.start(push);
    const flow = () => runBrowserFlow({
      project: json, files: { ...files, ...b.files }, steps,
      // (the part's resources: the synthesis's used of available and its check, #795)
      resources: findPart(json.device?.part) ? resourcesOf(findPart(json.device.part), json.device.package) : null,
      synthUpToDate: upToDate ? { report: before ? { synthesis: before.synthesis, files: { netlist: before.files?.netlist, synthesis: before.files?.synthesis } } : null } : null,
      onLine: push, signal: ctl.signal, checked,
      onWrite: (path, data) => {
        if (job.cancelled) return;
        b.files[path] = data;
        if (folder) writes.push(folder.writeBuild(name, path, data).catch(e => push(`WARNING: ${path} was not written into the workspace folder: ${e.message}`)));
      },
      onReport: r => { if (!job.cancelled) { b.report = keepModels(reportsOf(json, r), earlier, b); reported = true; } },
    });
    (lone ? lone.then(l => { if (l) { json = l.project; Object.assign(files, l.texts); push(l.said); } return flow(); }) : flow()).then(async res => {
      await Promise.all(writes);
      if (job.cancelled) throw Object.assign(new Error('cancelled by user'), { cancelled: true });
      if (res.report) { b.report = keepModels(reportsOf(json, res.report), earlier, b); reported = true; }
      if (res.view) b.view = res.view;
      // the Design Summary's reports and the FPGA view's model, for the next visit (as the full application)
      if (folder) {
        await saveBuildResults(folder, name, { report: reported ? b.report : null, view: b.view, modelVersion: MODEL_VERSION })
          .catch(e => push(`WARNING: build/reports.json was not written into the workspace folder: ${e.message}`));
      }
      const bit = b.files[`build/${json.top}.bit`];
      // (how to program the board's flash with its maker's tool, as the local server says it, #6956)
      const flash = res.ok && b.files[`build/${json.top}_prom.bin`] && vendorFlashText(findBoard(json.board), json.top);
      if (flash) push(`Programming file: ${flash}`);
      if (res.ok && bit) job.download = { filename: `${json.top}.bit`, url: URL.createObjectURL(new Blob([bit], { type: 'application/octet-stream' })) };
      if (res.ok) await record?.done();
      job.status = res.ok ? 'ok' : 'error';
      job.error = res.ok ? null : `Silinx toolchain failed${res.error ? `: ${res.error}` : ''}`;
    }).catch(e => { if (!e.cancelled) push(`ERROR:Silinx - ${e.message}`); job.status = 'error'; job.error = e.message; });
    return { job: id };
  },
  // (a Zynq's PS program, clang and lld in this browser, #5904)
  psProgram: localPsProgram({ store: () => store, load: name => ops.load(name), addJob, jobId: () => `local-${++jobSeq}`, buildOf, buildFile: (name, path) => buildFileOf(name, path),
    bitEntry: (name, id) => bitEntryOf(name, id) }),
  // (its PL as a PYNQ overlay, #9247: web/js/api-local-pynq.js, loaded with the first of them)
  pynqOverlay: async (name, node) => (await import('./api-local-pynq.js')).localPynqOverlay({ store, load: n => ops.load(n), addJob, jobId: () => `local-${++jobSeq}`, buildOf, buildFile: buildFileOf, bitEntry: bitEntryOf })(name, node),
  reports: async (name, node) => (node ? localNodeReports(builds.get(name), node, path => buildFileOf(name, path)) : (await savedBuild(name))?.report || { available: false }),   // (an FPGA device's, #5632, #7984)
  fpgaView: async (name, node) => (node ? localNodeView(builds.get(name), name, node, store.kind === 'folder' ? store : null) : (await savedBuild(name))?.view || { available: false, reason: 'no-ncd' }),
  buildFile: (name, path) => buildFileOf(name, path),
  // (Identify's serial numbers on this computer, #8232: the browser's own storage, by project and device; Identify itself
  // needs the local server in this edition)
  boardSerials: boardsNow,
  rememberBoard: async (name, node, serial) => (await boardsHere()).rememberHere(name, node, serial, boardsAt),
  // (Identify in this browser, #8232: web/js/api-local-identify.js, loaded at its first use)
  identifyCandidates: async (name, node) => (await identifyHere()).identifyCandidates(name, node),
  identify: async (name, node, number) => (await identifyHere()).identify(name, node, number),
  bitinfo: async name => {
    let top = null;
    try { top = builtTop(await projectJson(name)); } catch { /* no project */ }
    // (an iCE40's .bin, a Gowin's .fs: their size, #2298)
    const bin = top && await bitOf(name, `build/${top}.bin`);
    if (bin) return { available: true, size: bin.length, ice40: true };
    const fs = top && await bitOf(name, `build/${top}.fs`);
    if (fs) return { available: true, size: fs.length, gowin: true };
    const bit = top && await bitOf(name, `build/${top}.bit`), hd = bit && bitHeader(bit);
    // (an ECP5's .bit, ecppack's: no Xilinx header, its size, #2298)
    if (bit && !hd && openOnlyDevice((await projectJson(name)).device)) return { available: true, size: bit.length, ecp5: true };
    // (the Silinx toolchain's fixed header date: when the build made it, #7538)
    return hd ? { available: true, designName: hd.design, part: `${hd.part}${hd.package}`, ...bitMadeTime(hd, (await savedBuild(name))?.report?.bit?.mtime) } : { available: false, reason: 'no bitstream in this browser' };
  },
  // { project, bitfile, bitData? (a .bit chosen from the disk), board, force }: the board's USB driver by its board and the file
  // (core/usb-program.js: the Adept's, an iCE40's flash, an FT2232H's JTAG for the 7-series and the Gowin, #2298)
  // (`device`: an FPGA device of the bench's, its board's variant's, #7984; else the project's)
  // (`serial`: the device's board stored by Identify, #8232, the one taken among those this browser may use)
  program: async ({ project, bitfile, bitData, board, device = null, force = false, serial = null, ask = false, boards = null, id = null } = {}) => usbJob('program', async log => {
    const pjb = project && await projectJson(project);
    refuseFirst(log, project, pjb, 'programming the board');
    // (a board whose USB this browser does not drive: said before its bitstream is asked for, #8494)
    const notDriven = notDrivenText(findBoard(board || pjb?.board));
    if (notDriven) fail(notDriven);
    const data = bitData || await bitOf(project, bitfile);
    if (!data) fail(/\.(bin|fs)$/i.test(bitfile || '') ? `no ${bitfile} in this browser: run Generate Programming File first`
      : `no bitstream ${bitfile || ''} in this browser: run Generate Programming File first, or choose a .bit file`);
    return programUsb({ board: findBoard(board || pjb?.board), device: device || pjb?.device || null, file: bitfile || '', data, getUsb: async (v, f) => {
      const d = await adeptDevice(v, f, serial, log, ask, boards), taken = boards?.take(id, d, `serial ${await usbSerial(d) || '?'}`);
      if (taken) fail(taken);   // (another device's of the run, #11752)
      return d;
    }, log, force });
  }),
  scan: async ({ board } = {}) => usbJob('scan', async log => scanUsb({ board: findBoard(board), getUsb: adeptDevice, log })),
  // the logic analyzer's capture (#3176): the core's spec and probes the page made (web/js/capture-ui.js, as Implement
  // inserts it), over the board's Adept USB; the capture kept as this session's build/capture.json
  capture: async (name, { spec, probes, top, clock, arm = true, timeoutS = 10, node = null, board = null, serial = null } = {}) => usbJob('capture', async log => {
    const pjc = await projectJson(name).catch(() => null);
    if (pjc && !isTrusted(pjc)) refuseFirst(log, name, pjc, 'the logic analyzer\'s capture');   // (as the local server's, #6921)
    if (!spec) fail('the capture\'s settings do not fit the design: Logic Analyzer Settings');
    if (captureLinkError(spec.family)) fail(captureLinkError(spec.family));
    const notDriven = notDrivenText(findBoard(board ?? pjc?.board), 'capture its signals');   // (#8494)
    if (notDriven) fail(notDriven);
    // (a bench's device's board: Identify's of this browser, else its own USB id's, #11281; one asked for again, #11362: the one chosen
    // now, never the project's serial's nor the only one this browser may use)
    const { serials, ask } = node == null ? { serials: {}, ask: [] } : await boardsNow(name), again = ask.includes(node);
    const own = again ? null : Object.hasOwn(serials, node ?? '') ? serials[node] : serial;
    const link = await adeptLink(await adeptDevice(undefined, undefined, own, log, again), spec, { log });
    let cap;
    try { cap = await runCapture(link, spec, { arm, timeoutMs: timeoutS * 1000, log }); } finally { await link.close(); }
    const capture = captureRecord({ top, clock, spec, probes, cap });
    const file = node == null ? 'build/capture.json' : `build/nodes/${node}/capture.json`;
    sessionCaptures.keep(name, file, JSON.stringify(capture, null, 1));
    return { capture, file };
  }),
  // the Platform Flash (core/xcf.js): { project, op, bitfile, bitData? (a .bit chosen from the disk),
  // verify, reconfigure }; the lines of the full application's (server/programmer.js promJob); a
  // backup (read) is downloaded
  prom: async ({ project, op, bitfile, bitData, verify = true, reconfigure = false } = {}) => usbJob('prom', async (log, job) => {
    const pjp = project && await projectJson(project);
    refuseFirst(log, project, pjp, 'programming the PROM');
    if (!PROM_OPS.includes(op)) fail(`unknown PROM operation '${op}' (valid: ${PROM_OPS.join(', ')})`);
    const notDriven = notDrivenText(findBoard(pjp?.board), 'program its PROM');   // (#8494)
    if (notDriven) fail(notDriven);
    let bit = null;
    if (op === 'program' || op === 'verify') {
      bit = bitData || await bitOf(project, bitfile);
      if (!bit) fail(`no bitstream ${bitfile || ''} in this browser: run Generate Programming File first (it writes build/<top>_prom.bit for the PROM), or choose a .bit file`);
      const hd = bitHeader(bit);
      if (!hd) fail(`${bitfile || 'the file'} is not a .bit file`);
      log(`PROM image ${bitfile}: design ${hd.design}, part ${hd.part.replace(/^xc/, '')}${hd.package}, built ${hd.date} ${hd.time}`);
      if (!/_prom\.bit$/i.test(bitfile || '')) log('WARNING: this does not look like a PROM bitstream (built with StartUpClk:Cclk); a JTAG-clock bitstream will not boot from flash.');
    }
    log(`Platform Flash: ${op}${reconfigure && op === 'program' ? ' + reload FPGA from PROM' : ''}`);
    const r = await promAdept(await adeptDevice(), { op, bit, verify, reconfigure: op === 'program' && reconfigure, log });
    if (r.data) {
      const filename = `prom-${new Date().toISOString().replace(/[:.]/g, '-')}.bin`;
      job.download = { filename, url: URL.createObjectURL(new Blob([r.data], { type: 'application/octet-stream' })) };
      log(`PROM backup: ${filename} (${r.data.length} bytes)`);
    }
    log(`Platform Flash ${op} finished.`);
    return { op, prom: r.prom };
  }),
  job: async (id, since = 0) => {
    const j = jobs.get(id) || fail(`job '${id}' not found`);
    return { ...j, lines: j.lines.slice(+since), next: j.lines.length };
  },
  // as the server's: a running job that can stop (an implementation) is told to, and ends with
  // status 'error' ('cancelled by user'); the USB jobs run to their end (a board half programmed)
  cancelJob: async id => {
    const j = jobs.get(id) || fail(`job '${id}' not found`);
    if (j.status === 'running' && j.cancel && !j.cancelled) {
      j.cancelled = true;
      j.lines.push('*** cancel requested ***'); j.next = j.lines.length;
      j.cancel();
    }
    return { ...j, lines: [], next: j.lines.length };
  },
  // the .xise and its files through the import gate (#2830), as the server's import-xise route
  importXise: async ({ name, xise, files = {} }) => {
    const g = gateEntries([{ path: 'project.xise', data: xise }, ...Object.entries(files).map(([path, data]) => ({ path, data }))]);
    const x = g.files.find(f => f.path === 'project.xise') ?? fail(`the .xise: ${g.refusals.find(r => r.path === 'project.xise')?.reason}`);
    const r = xiseProject(name, x.text, Object.fromEntries(g.files.filter(f => f !== x && f.text != null).map(f => [f.path, f.text])));
    return { project: await ops.put(name, markUntrusted(r.json), r.files), warnings: [...gateMessages(g), ...r.warnings] };
  },
  syncXise: async () => fail('not available in the standalone edition (use File > Export Project (.zip)…, Xilinx ISE)'),
  // (backup: Export Project (.zip)…'s, a Silinx project's a back-up of it, recorded: #4971)
  exportZip: async (name, kind = 'xilinx', { copy = false, backup = false } = {}) => {
    // (the project as it is at one moment, its files byte for byte, as the server's, #9937)
    const p = await readStoreWhole(store, name, { exact: true }), dataOf = (path, text) => p.bytes.get(path) ?? text;
    if (kind === 'silinx') {   // the whole Silinx project as it is
      if (backup) recordProjectBackup(backupKey(store, name), 'export');
      // (a copy given out: its origin, its ancestor carried and kept, #4205)
      const c = copy ? await giveCopyLocal(name, p) : null;
      const entries = [{ path: 'silinx.json', data: JSON.stringify(c ? c.copy : p.json, null, 2) + '\n' },
        ...Object.entries(p.files).filter(([k]) => !/\.xise$/i.test(k)).map(([path, data]) => ({ path, data: /\.circ\.json$/i.test(path) ? withoutSerials(path, data) : dataOf(path, data) })),   // (no serial number, #8232)
        ...(c?.snapshot ? [{ path: ANCESTOR_FILE, data: snapshotText(c.snapshot) }] : [])];
      return { blob: new Blob([await createZip(entries, browserCodec())], { type: 'application/zip' }), filename: `${name}-silinx.zip`, warnings: [] };
    }
    const docs = {};
    for (const [k, v] of Object.entries(p.files)) if (/\.sch\.json$/i.test(k)) { try { docs[k] = JSON.parse(v); } catch { /* skip */ } }
    const sch = exportIseSchematics(p.json, docs, p.files);
    // C sources go out as their HDL (#2320)
    if (needsCHdl(Object.keys(p.files))) await loadCHdl();
    const c = exportCSources(p.json, Object.fromEntries(Object.entries(p.files).filter(([k]) => isCSource(k))), p.files);
    const sources = { ...p.files, ...Object.fromEntries(c.files.map(f => [f.path, f.text])) };
    const xml = exportXise(p.json, { sources, schematics: sch.schematics, extraFiles: [...sch.extraFiles, ...c.extraFiles], exists: f => f in p.files });
    // (XST does not parse VHDL-2008's process(all): the VHDL with its sensitivity lists written out, #6870)
    const { explicitSensitivity, hdlOf } = await import('../../core/xst-sensitivity.js');
    const forXst = explicitSensitivity(hdlOf(sources));
    const xst = (path, data) => ({ path, data: forXst.has(path) ? forXst.get(path) : added.has(path) ? data : dataOf(path, data) });
    const generated = [...sch.files, ...c.files];
    const added = new Set(generated.map(f => f.path));
    // Xilinx ISE project: no Silinx-only files (silinx.json, the drawings, the bench: SILINX_ONLY)
    const entries = [{ path: `${name}.xise`, data: xml },
      ...generated.map(f => xst(f.path, f.text)),
      ...Object.entries(p.files).filter(([k]) => k !== `${name}.xise` && !added.has(k) && !isCSource(k) && !SILINX_ONLY.test(k)).map(([path, data]) => xst(path, data))];
    return { blob: new Blob([await createZip(entries, browserCodec())], { type: 'application/zip' }), filename: `${name}.zip`, warnings: [...iseSvWarnings(p.json), ...sch.warnings, ...c.warnings] };   // (#8034)
  },
  // the zip's entries as a project (project-store.js projectFromZip: every path inside the project,
  // silinx.json normalised, what was dropped in the warnings), then stored
  // (through the import gate, #2830: its caps checked while the zip is read, each entry's name and content)
  // an old project bundle (.silinx.json, #3548) is read as such a zip: its silinx.json and its files
  // Merge Contribution… (#4206): as the server's routes (core/merge-apply.js), on this storage
  mergePreview: async (name, zip) => { const m = await mergeOf(); return m.apply.previewOf(await m.apply.previewMerge(m.storage, name, await m.contribution(zip))); },
  mergeContribution: async (name, zip, resolve = {}, label = '') => {
    const m = await mergeOf();
    const r = await m.apply.applyMerge(m.storage, name, await m.contribution(zip), resolve);
    return { written: r.written, removed: r.removed, renamed: r.renamed, regenerated: r.regenerated, taken: r.taken, untrusted: r.untrusted, lines: m.apply.mergeLines(name, label || 'the contribution', r) };
  },
  undoMerge: async name => { const m = await mergeOf(); return m.apply.undoMerge(m.storage, name); },
  // the project's versions (#5740): as the server's routes, in this browser's IndexedDB
  listVersions: async (name, { path = null } = {}) => { await ops.project(name); const v = await versionsOf(), warning = await v.warning(name); return { versions: await v.list(name, { path }), ...(warning ? { warning } : {}) }; },
  saveVersion: async (name, { label = '', author = '', reason = 'manual', editor = false } = {}) => { await ops.project(name); return (await versionsOf()).save(name, { label, author, reason, editor }); },
  readVersion: async (name, id) => (await versionsOf()).read(name, id),
  versionDiff: async (name, id) => (await versionsOf()).diff(name, id),   // (#5741)
  restoreVersion: async (name, id, { path = null, author = '' } = {}) => { await ops.project(name); return (await versionsOf()).restore(name, id, { path, author }); },
  importZip: async (name, file) => {
    if (file.size > GATE_LIMITS.maxArchive) fail(`the zip is larger than ${GATE_LIMITS.maxArchive >> 20} MB, the most an import takes`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const bundle = bytes[0] === 0x50 ? null : bundleEntries(new TextDecoder().decode(bytes));   // (a zip starts with 'PK')
    let gated;
    try { gated = bundle ? gateEntries(bundle) : await gateZip(bytes, browserCodec()); } catch (e) { fail(e.message); }
    const p = projectFromZip(name, gated, { xiseProject, textOf, binary: store.kind === 'folder' });
    if (await store.exists(name)) fail(`project '${name}' already exists`);
    // (a copy: an id of its own, its origin kept, its ancestor kept apart, checked: #4205)
    const c = gated.files.some(f => /(^|\/)silinx\.json$/.test(f.path)) && !gated.files.some(f => /\.xise$/i.test(f.path)) ? await receivedCopy(p.json, p.ancestor) : null;
    const project = await ops.put(name, c ? { ...p.json, id: c.json.id, origin: c.json.origin } : p.json, p.files, { bytes: p.bytes });
    if (c?.snapshot) snapshotsOf(name).save(c.snapshot);
    return { project, missing: p.missing, warnings: [...p.warnings, ...(c?.warnings || [])] };
  },
};

// as api.js's: the lines as they come, until the job ends (the browser flow runs in a Web Worker)
export async function followJob(id, onLine) {
  let since = 0;
  for (;;) {
    const j = await api.job(id, since);
    for (const l of j.lines) onLine(l);
    since = j.next;
    if (j.status !== 'running') return j;
    await new Promise(r => setTimeout(r, 150));
  }
}
