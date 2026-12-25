// The MCP server's tools of a design's link (#2826, server/mcp.js, #2674), as the interface's Share Project… and the
// opening of a link: project_link makes a project's link (the project inside it, core/design-link.js; the view, the
// module, a guided lab opened beside it), open_link makes a project of a link (the design inside it, or an example),
// as the interface does when it is opened at that address: a project of the workspace that differs is never replaced
// (#2829), one that is the same is the link's. A zip at an address is not fetched (the MCP server reaches nothing on the
// network but GitHub's API): the client downloads it into the exchange folder and imports it (import_project). A short
// link (#3223, core/gist-link.js): project_link short makes one (a secret gist of the account of the server's GH_TOKEN),
// open_link opens one (its gist read through GitHub's API, no token needed).
import { BENCH_PATH } from '../core/bench-doc.js';
import fs from 'node:fs';
import path from 'node:path';
import { exampleName } from '../core/examples.js';
import * as P from './projects.js';
import { readProjectWhole } from './whole-read.js';
import { actionTool } from './mcp-actions.js';
import { toolError, readProject, STR, PROJECT } from './mcp-util.js';
import { projectNameError } from '../core/project-name.js';
import { QR_MAX_BYTES, qrSvg } from '../core/qr.js';
import '../core/c-hdl-ready.js';   // (viewHdl of a C source)
import { loadCircuitHdl, needsCircuitHdl } from '../core/circuit-hdl-lazy.js';   // (#9987)
import { BOARD_RE, MODULE_RE, LINK_LIMITS, LINK_VIEWS, SITE_URL, decodeDesign, encodeDesign, makeLink, parseLink, sameFiles, viewProblem } from '../core/design-link.js';

const VIEW_NAMES = { try: 'Try it', simulate: 'the simulation' };
const NEXT = { simulate: 'simulate runs its test bench', try: 'Try it is the interface\'s: a schematic\'s or a circuit\'s live simulation, a state diagram\'s, a Petri net\'s or an ASM chart\'s simulation, an HDL top module\'s on its board (try_it device)' };
const text = d => (typeof d === 'string' ? d : Buffer.from(d).toString('utf8'));

// a project's files as { path: text } (silinx.json left out), none of them changed meanwhile (#9937)
const projectFiles = async name => Object.fromEntries([...(await readProjectWhole(P, name)).files].map(([rel, data]) => [rel, data.toString('utf8')]));
const linkFail = e => (e.linkError ? toolError(e.message) : e);
// (the KiCad part files no drawing uses, left out of the link, #4573: core/link-parts.js)
const partsLeft = e => (e.parts.length ? `; ${e.parts.length} file${e.parts.length > 1 ? 's' : ''} of its KiCad parts that no drawing uses left out (parts/)` : '');
// the ids of the guided labs a project can run (core/labs.js listLabs, #3179)
async function labIds(name) {
  const { listLabs } = await import('../core/labs.js');
  return (await listLabs(await P.fileTree(name), rel => P.readFile(name, rel), { example: name })).labs.map(l => l.id);
}

// where a short link is made (#3995), the words of Share Project…'s line (web/js/link-copy.js)
const accountLine = a => `Signed in to GitHub as ${a.login || '?'}; ${!a.repository ? 'the project is in no GitHub repository' : `the project is in the repository ${a.repository} (${a.private === true ? 'private' : a.private === false ? 'public' : 'not seen with this sign-in'})`}.`;

// the addresses a link opens (#8721): Silinx's site (SITE_URL, and its pages under it: dev/) or a Silinx server of this
// computer (loopback), never a site an assistant led astray chooses, which the link would hand the project (or a short
// link's key)
const LOOPBACK_HOST = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])$/;
const baseAllowed = url => !url.username && !url.password && (url.href.startsWith(SITE_URL) || LOOPBACK_HOST.test(url.hostname));

// the links', one tool's actions (#5520: LINK_TOOLS)
const LINK_ACTIONS = [
  {
    name: 'project_link', title: 'A project\'s link (Share Project…, a copy)',
    description: `The link that opens a project in Silinx, as Share Project… with A copy (Share Module… with top), for slides: the whole project compressed in the link, opening in view try (live simulation; an HDL top on its board) or simulate. Over ${LINK_LIMITS.slides} characters some slide tools cut it; over ${LINK_LIMITS.maxEncoded} it cannot be made (export_project kind silinx, hosted, opened by #open=<its https address>). Anyone with the link has the whole project, comments included.`,
    inputSchema: { type: 'object', properties: {
      project: PROJECT, view: { type: 'string', enum: LINK_VIEWS, description: 'What the link opens: try or simulate (default: the project only).' },
      top: STR('The module to open (default: the project\'s top); with view simulate, the test bench (default: the project\'s).'),
      base: STR(`The address of Silinx the link opens: ${SITE_URL} (the default) or a page under it, or a Silinx server of this computer (e.g. http://localhost:3000/).`),
      lab: STR('A guided lab of the project to open beside it (its id: lab action list).'),
      short: { type: 'boolean', description: 'A short link (#gist=…): the project encrypted in a secret gist of the server\'s GH_TOKEN account; only the link opens it.' },
      qr: { type: 'boolean', description: `The link's QR code too, an SVG. A link longer than a QR code holds (${QR_MAX_BYTES} bytes) has none, a warning saying so.` },
      expires_days: { type: 'integer', minimum: 0, maximum: 3650, description: 'With short: the link expires after this many days (0 or none: never). Making one deletes the account\'s expired Silinx gists.' },
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    async run({ project: name, view, top, base = SITE_URL, lab, short = false, expires_days: days = 0, qr = false }) {
      const pj = await readProject(name);
      if (view !== undefined && !LINK_VIEWS.includes(view)) throw toolError(`view: one of ${LINK_VIEWS.join(', ')}`);
      let url;
      try { url = new URL(base); } catch { throw toolError(`base: '${base}' is not an address`); }
      if (url.protocol !== 'https:' && url.protocol !== 'http:') throw toolError(`base: '${base}' is not an http(s) address`);
      if (!baseAllowed(url)) throw toolError(`base: '${base}' is neither Silinx's site (${SITE_URL}) nor a Silinx server of this computer (http://localhost:<port>/): a link opens only there`);
      const files = await projectFiles(name);
      if (needsCircuitHdl(Object.keys(files))) await loadCircuitHdl();
      const problem = viewProblem(pj, files, { view, top });
      if (problem) throw toolError(problem);
      if (lab !== undefined) { const ids = await labIds(name); if (!ids.includes(lab)) throw toolError(`lab: no lab '${lab}' in the project '${name}' (${ids.join(', ') || 'none'})`); }
      const { exportProjectZip } = await import('./project-zip.js');
      const { gateZip } = await import('../core/import-gate.js');
      const { NODE_CODEC } = await import('./impl-routes.js');
      // (a copy given out, as Share Project's link: its origin in the link, its ancestor kept by the project, #4205)
      const { ANCESTOR_FILE } = await import('../core/project-rev.js');
      const entries = (await gateZip((await exportProjectZip(P, name, 'silinx', { copy: true })).zip, NODE_CODEC)).files.filter(e => e.path !== ANCESTOR_FILE);
      let e, link;
      try {
        e = await encodeDesign(entries);
        link = makeLink(url.href, { design: e.design, view, top, lab });
      } catch (err) { throw linkFail(err); }
      if (days && !short) throw toolError('expires_days: only a short link expires (give short: true)');
      if (short) {
        const GH = await import('./git-github.js');
        let g;
        try { g = await GH.makeGist(e.design, { days }); } catch (err) { throw toolError([err.message, ...(err.hint ? [`Hint: ${err.hint}`] : [])].join('\n')); }
        link = makeLink(url.href, { gist: `${g.id}.${g.key}`, view, top, lab });
        // (where it is made, as Share Project… says it, #3995: the account, the project's repository, private or public)
        const where = await GH.shortLinkAccount(name).catch(() => null);
        const said = where ? `\n${accountLine(where)}` : '';
        const svg = qr ? qrSvg(link) : null;
        return { text: `${svg ? 'With its QR code (qr, an SVG). ' : ''}The short link of '${name}'${view ? `, opening ${VIEW_NAMES[view]}` : ''}${top ? ` of ${top}` : ''}${lab ? `, with the lab '${lab}'` : ''} (${link.length} characters${partsLeft(e)}; the project encrypted in a secret gist${g.url ? `, ${g.url}` : ''}${g.expires ? `; it expires on ${g.expires.slice(0, 10)}` : ''}):\n${link}${g.deleted.length ? `\n${g.deleted.length} expired short link${g.deleted.length > 1 ? 's' : ''} deleted from the account's gists.` : ''}${said}`, data: { project: name, link, length: link.length, view: view || null, top: top || null, ...(lab ? { lab } : {}), left: e.left, parts: e.parts, warnings: [], gist: g.id, expires: g.expires, deleted: g.deleted, account: where, ...(svg ? { qr: svg } : {}) } };
      }
      const warnings = link.length > LINK_LIMITS.slides ? [`WARNING: the link is ${link.length} characters long: some slide tools cut a link longer than ${LINK_LIMITS.slides} (a zip hosted elsewhere makes a short one)`] : [];
      const svg = qr ? qrSvg(link) : null;
      if (qr && !svg) warnings.push(`WARNING: the link is ${link.length} characters, too long for a QR code (at most ${QR_MAX_BYTES}): a short link (short: true) has one`);
      const lines = [...warnings, `The link of '${name}'${view ? `, opening ${VIEW_NAMES[view]}` : ''}${top ? ` of ${top}` : ''}${lab ? `, with the lab '${lab}'` : ''} (${link.length} characters${e.left.length ? `; ${e.left.join(', ')} made again from ${e.left.length > 1 ? 'their drawings' : 'its drawing'}` : ''}${partsLeft(e)}${svg ? '; its QR code: qr, an SVG' : ''}):`, link];
      return { text: lines.join('\n'), data: { project: name, link, length: link.length, view: view || null, top: top || null, ...(lab ? { lab } : {}), left: e.left, parts: e.parts, warnings, ...(svg ? { qr: svg } : {}) } };
    },
  },
  {
    name: 'open_link', title: 'Open a design from a link',
    description: 'Make a project from a Silinx link (#design=…, #gist=…, #open=example:<name>), as opening it in the interface does; returns what it opens (view, top, lab). Named after the design (or name); one of that name with the same files is kept, one that differs never replaced. A #open=https://… zip is not fetched: download it to the exchange folder, then import_project.',
    inputSchema: { type: 'object', properties: {
      link: STR('The link (the whole address, or its part from #).'),
      name: STR('The new project\'s name (default: the design\'s, or the example\'s).'),
    }, required: ['link'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ link, name }) {
      if (typeof link !== 'string' || !link) throw toolError('link: a Silinx link');
      let opts;
      try { opts = parseLink(link.includes('#') ? link.slice(link.indexOf('#')) : link); } catch (e) { throw linkFail(e); }
      if (!opts) throw toolError('the link has no design (#design=… or #open=…)');
      const { source, view, top, board, lab = null } = opts;
      if (source.kind === 'zip') throw toolError(`the link opens a zip at ${source.url}: the MCP server fetches nothing from the network (download it into the exchange folder, then import_project)`);
      // (a short link: its gist read from GitHub, then the design as a design link's)
      if (source.kind === 'gist') {
        try { opts.source = { kind: 'design', design: await (await import('./git-github.js')).readGist(source) }; } catch (e) { throw linkFail(e); }
        return LINK_ACTIONS[1].run({ link: makeLink(SITE_URL, { design: opts.source.design, view: view || null, top: top || null, board: board || null, lab }), name });
      }
      if (name !== undefined && projectNameError(String(name))) throw toolError(projectNameError(String(name)));
      const warnings = [];
      let pjName, files, project, make;
      if (source.kind === 'design') {
        let d;
        try { d = await decodeDesign(source.design); } catch (e) { throw linkFail(e); }
        warnings.push(...d.warnings.map(w => `WARNING: ${w}`));
        pjName = name || d.name;
        project = d.project;
        // (the design's own board and modules checked as names, as the link's board= and top= are, #3528)
        for (const k of ['top', 'simTop']) if (project[k] != null && project[k] !== '' && !(typeof project[k] === 'string' && MODULE_RE.test(project[k]))) throw toolError(`the link's design: its ${k} is not a module name`);
        if (project.board != null && project.board !== '' && !(typeof project.board === 'string' && BOARD_RE.test(project.board))) throw toolError('the link\'s design: its board is not a board name');
        files = Object.fromEntries(d.entries.filter(x => x.path !== 'silinx.json').map(x => [x.path, text(x.data)]));
        if (board && board !== project.board) warnings.push(`WARNING: the link's board ${board} is not the design's (${project.board || 'none'}): the design's kept`);
        make = async () => {
          const { importProjectEntries } = await import('./project-zip.js');
          // (the gate's result of decodeDesign, #2830; its refusals already among the link's warnings)
          const r = await importProjectEntries(P, pjName, d.gated, toolError);
          warnings.push(...r.warnings.filter(w => !d.warnings.includes(w)).map(w => `WARNING: ${w}`), ...r.missing.map(m => `WARNING: ${m}: listed by the project, not found`));
        };
      } else {
        const example = exampleName(source.name);   // (an example's old name, #5894)
        const dir = path.join(P.EXAMPLES_DIR, example);
        if (!fs.existsSync(path.join(dir, 'silinx.json'))) throw toolError(`the link names no example '${example}' (list_examples)`);
        pjName = name || example;
        ({ project, files } = P.exampleFiles(example));
        // (as its project is made: its files in its device's folder, #7013, #7300, compared with a project of it; the bench
        // the layout reads, then left out: the project's carries its device's settings, sameFiles' bench rule, #6834)
        const [{ missingBench }, { inDeviceFolder }] = await Promise.all([import('../core/project-bench.js'), import('../core/device-folder.js')]);
        const b = missingBench(project, Object.keys(files));
        ({ json: project, files } = inDeviceFolder(project, b ? { ...files, [b.path]: b.text } : files));
        if (b) delete files[b.path];
        // (its constraints file named after its top, as the project made of it, #8302)
        ({ project, files } = (await import('../core/top-constraints.js')).topNamedFiles(project, files));
        const { BOARDS } = await import('./devices.js');
        if (board && !BOARDS.some(b => b.id === board)) throw toolError(`the link's board '${board}' is not a board (list_devices)`);
        const other = board && board !== project.board;
        // (on another board: New Project from the example for it, its pins the board's)
        make = async () => {
          if (other) { const { resolveBoard } = await import('./devices.js'); await P.createProject({ name: pjName, template: example, board, device: resolveBoard(board).device, madeBy: 'mcp' }); }
          else await P.createProject({ name: pjName, template: example, madeBy: 'mcp' });   // (untrusted, #2981)
        };
        if (other) project = { ...project, board };
      }
      // (a single device's top on its bench's part, #7191: the link's project read as it is)
      if (needsCircuitHdl(Object.keys(files || {}))) await loadCircuitHdl();
      const problem = viewProblem((await import('../core/device-settings.js')).projectFromBench(project, files?.[BENCH_PATH] ?? null), files, { view, top });
      if (problem) throw toolError(problem);
      let created = false;
      if (fs.existsSync(P.projectDir(pjName))) {
        // the same project already (its files, silinx.json left out): the link's; else never replaced (#2829)
        const same = sameFiles(await projectFiles(pjName), files);
        if (!same) throw toolError(`project '${pjName}' exists and differs from the link's design: it is not replaced (give another name, or delete_project first)`);
      } else { await make(); created = true; }
      const pj = await P.readProject(pjName);
      if (lab && !(await labIds(pjName)).includes(lab)) warnings.push(`WARNING: the project has no lab '${lab}' (lab action list)`);
      const lines = [...warnings, `${created ? 'Opened the link as the new project' : 'The link\'s design is the project'} '${pjName}'${created ? '' : ' already (unchanged)'}: top ${pj.top || '(none)'}, ${pj.board || 'no board'}${view ? `; the link opens ${VIEW_NAMES[view]}${top ? ` of ${top}` : ''} (${NEXT[view]})` : ''}${lab ? `; the link opens the lab '${lab}' (lab action show)` : ''}.`];
      // (a design's names and its warnings, which name its files: the link's own text, #3528)
      return { text: lines.join('\n'), data: { project: pjName, created, view, top, board: pj.board || null, ...(lab ? { lab } : {}), warnings },
        // (#6929: a project that was there already, its silinx.json not compared: its top and board are its own text)
        untrusted: source.kind === 'design' ? 'the link\'s design: its names, and the warnings, which name its files' : !created ? 'the project\'s top and board (its silinx.json)' : warnings.length ? 'the warnings' : undefined };
    },
  },
  // File ▸ Short Links… (#3635, web/js/short-links.js): the short links of the account of the server's GH_TOKEN
  {
    name: 'short_links', title: 'Short Links (list)',
    description: 'The short links (#gist=…) of the server\'s GH_TOKEN account, as File ▸ Short Links… lists them, newest first, each with when it was made and expires. The link itself is not on GitHub (its key is only in the link).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: true },
    async run() {
      const GH = await import('./git-github.js');
      let list;
      try { list = await GH.listShortLinks(); } catch (err) { throw toolError([err.message, ...(err.hint ? [`Hint: ${err.hint}`] : [])].join('\n')); }
      const day = iso => String(iso || '').slice(0, 10);
      const lines = list.length ? [`${list.length} short link${list.length > 1 ? 's' : ''}, the newest first:`, ...list.map(g => `${g.id}: made ${day(g.created) || '?'}, ${g.expires ? `${g.expired ? 'expired' : 'expires'} ${day(g.expires)}` : 'never expires'} (${g.url})`)] : ['No short link in the account.'];
      return { text: lines.join('\n'), data: { links: list } };
    },
  },
  {
    name: 'delete_short_link', title: 'Short Links (delete)',
    description: 'Delete short links of the server\'s GH_TOKEN account, as Short Links…\'s Delete Selected and Delete Expired do: gists (ids from link list), the expired ones, or all; only Silinx\'s gists, any other id refused before anything is deleted. A deleted link no longer opens.',
    inputSchema: { type: 'object', properties: {
      gists: { type: 'array', items: { type: 'string' }, description: 'The gists\' ids (link list).' },
      expired: { type: 'boolean', description: 'Delete every expired short link instead.' },
      all: { type: 'boolean', description: 'Delete every short link of the account instead.' },
    }, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    async run({ gists = [], expired = false, all = false }) {
      if ([gists.length > 0, expired, all].filter(Boolean).length > 1) throw toolError('give one of gists, expired: true or all: true');
      if (!expired && !all && !gists.length) throw toolError('give gists (their ids: link list), expired: true or all: true');
      const GH = await import('./git-github.js');
      let deleted;
      try {
        // (every one: the account's listed first, as the header's check box selects the rows listed)
        const ids = all ? (await GH.listShortLinks()).map(g => g.id) : gists;
        deleted = all && !ids.length ? [] : await GH.deleteShortLinks({ ids, expired });
      } catch (err) { throw toolError([err.message, ...(err.hint ? [`Hint: ${err.hint}`] : [])].join('\n')); }
      return { text: `${deleted.length} short link${deleted.length === 1 ? '' : 's'} deleted${expired ? ' (the expired ones)' : all ? ' (every one)' : ''}${deleted.length ? `: ${deleted.join(', ')}` : ''}.`, data: { deleted } };
    },
  },
];

const ACTION = Object.fromEntries(LINK_ACTIONS.map(t => [t.name, t]));
export const LINK_TOOLS = [actionTool({
  name: 'link', title: 'A design\'s link (Share Project…, a copy; Short Links…)',
  description: 'A Silinx link, for slides. action: make (the project\'s link, as Share Project… with A copy: the whole project compressed in it, opening in view try or simulate; top, lab, base; qr: its QR code; short: a #gist= link, the project encrypted in a secret gist of the server\'s GH_TOKEN account, expires_days; over 2000 characters some slide tools cut it, over 64000 none is made), open (a project made from a link: #design=, #gist=, #open=example:<name>; name; one of that name with other files never replaced), list (the account\'s short links), delete (short links: gists, expired or all; only Silinx\'s). Anyone with a link has the whole project.',
  actions: { make: ACTION.project_link, open: ACTION.open_link, list: ACTION.short_links, delete: ACTION.delete_short_link },
})];
