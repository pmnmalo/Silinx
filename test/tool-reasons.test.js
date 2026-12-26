// Why a tool cannot be used, in Portuguese (#9542, web/js/i18n-tools.js): every such message the sources make, read from the
// code (test/tool-reasons.js: a new one with no Portuguese fails), no English word of Silinx's left; the statuses of the real
// functions, exactly; the console's lines of a process that say one, drawn in Portuguese, a tool's own as it wrote it; the
// MCP server's stay in English.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './ui/core-hooks.js';
import { expression, textsOf, toolMessages, TOOL_MISSING } from './tool-reasons.js';
import { iseStatus, HELP } from '../server/toolchain.js';
import { quartusStatus, QUARTUS_HELP } from '../server/quartus.js';
import { vivadoStatus, VIVADO_HELP } from '../server/vivado.js';
import { detectXc16 } from '../server/xc16-compile.js';
import { openStatus } from '../server/open-flow.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

// (an English word of a sentence of Silinx's; the names, paths, commands and settings left out first)
const ENGLISH = /\b(?:the|its|not|of|is|to|by|over|or|and|with|without|needs?|found|install(?:ed)?|used|here|only|yet|run|computer|machine|command|program|set|put|for|unknown|configured)\b/i;
const NAMES = /arduino-cli core install \S+|idf_tools\.py install \S+|npm install \S+|npm's|make install|'[^']*'|"[^"]*"|\{.*\}|<[^>]*>|\S*[/_]\S*|\w+\.\w+(?:\.\w+)*|PUT |put\b(?= impact)|docker image inspect|Place & Route|Web Serial|Post-\w+|LabTools/g;
const portuguese = (en) => {
  const pt = t(en);
  assert.notEqual(pt, en, `no Portuguese: ${en}`);
  assert.doesNotMatch(pt.replace(NAMES, ''), ENGLISH, `${en}\n${pt}`);
  return pt;
};

// what fills a hole of a message, by its expression
const IMAGE = 'the image silinx/xc16:2.10 on the ISE machine, over ssh', UNUSED = "not used (config.json's xc16.mode is ssh)";
const sample = (e) => (/^remote\.reason$/.test(e) ? IMAGE : /^(?:local|l)\.reason$/.test(e) ? UNUSED : /reason/.test(e) ? 'ssh not found'
  : /code/.test(e) ? '127' : /version/.test(e) ? '1.2' : /own\.tools|toolsOf/.test(e) ? 'nextpnr-ice40 and icepack' : e === 'flow.partOf' ? 'an ECP5 part' : e === 'name' ? 'mspdebug'
  : e === 'key' ? 'mspdebug' : e === 'fw' || e === 'or' ? 'x' : 'x1');
// the reasons that are no tool's: the file and the text's start, and why
const REVIEWED = {
  'server/impl-routes.js: no top module': 'the MCP\'s alone: the interface asks for no bitstream then',
  'web/js/api-local.js: no bitstream in this browser': 'the MCP\'s form of the answer: the interface shows no bitstream, not why',
  'web/js/collab-follow-api.js: following ': 'a viewer\'s status, never shown: its processes run in the owner\'s Silinx',
};
const reviewed = (m) => Object.keys(REVIEWED).find((k) => m.texts.some((x) => `${m.file}: ${x}`.startsWith(k)));

test('#9542 every message of the sources that says a tool cannot be used has its Portuguese', () => {
  const all = toolMessages(sample), seen = new Set();
  assert.ok(all.length > 110, `${all.length} messages found`);
  // (each tool of the issue is among them)
  for (const w of ['arduino-cli not found', 'OpenOCD not found', 'Xilinx ISE 14.7 not found', 'Intel Quartus Prime not found', 'AMD Vivado not found', 'bash not found', 'ssh not found', 'tar not found',
    "'x1' command not found", 'docker not found', "MPLAB IPE's ipecmd not found", 'no XC16 installed here', 'arm-none-eabi-gcc not found', 'neither mspdebug', 'adepttool is not installed', 'iMPACT not found'])
    assert.ok(all.some((m) => m.texts.some((x) => x.startsWith(w))), w);
  // (the vendors' run, written once for its tools: each one's messages, #11032)
  assert.deepEqual(all.filter((m) => m.file === 'server/vendor-run.js').flatMap((m) => m.texts).map((x) => x.split(' available ')[0]), ['Quartus is not', 'Vivado is not', 'Intel Quartus Prime not', 'AMD Vivado not']);
  const missing = [];
  for (const m of all) {
    const r = reviewed(m);
    if (r) { seen.add(r); continue; }
    for (const x of m.texts) try { portuguese(x.replace(/^(?:ERROR|NOTE): /, '')); } catch (e) { missing.push(`${m.file}:${m.line}: ${e.message}`); }
  }
  assert.deepEqual(missing, []);
  assert.deepEqual(Object.keys(REVIEWED).filter((k) => !seen.has(k)), [], 'reviewed messages no longer in the sources');
});

test('#9542 the check itself: a new message is found, its branches apart, and fails with no Portuguese', () => {
  const src = "return { available: false, reason: `gizmo ${v || ''} not found (${mac ? 'on macOS, no' : `run ${x}`})`.replace('  ', ' '), help };";
  const e = expression(src, src.indexOf('`'));
  assert.equal(e, "`gizmo ${v || ''} not found (${mac ? 'on macOS, no' : `run ${x}`})`.replace('  ', ' ')");
  const texts = textsOf(e, () => 'x1');
  assert.deepEqual(texts, ['gizmo x1 not found (on macOS, no)', 'gizmo x1 not found (run x1)']);
  assert.throws(() => portuguese(texts[0]), /no Portuguese/);
  for (const s of ['its upload needs gizmo on the local server: x', 'gizmo is not installed (or not on the PATH)', 'gizmo not found on PATH.']) assert.match(s, TOOL_MISSING);
  assert.doesNotMatch("project 'a' not found", TOOL_MISSING);
});

const cfg = (o) => ({ docker: {}, ssh: {}, quartus: {}, vivado: {}, ...o });
const none = { ise: {}, helpers: {} }, all = { ise: {}, helpers: { bash: 'x', docker: 'x', ssh: 'x', tar: 'x' } };
const onMac = (f) => { const was = Object.getOwnPropertyDescriptor(process, 'platform'); Object.defineProperty(process, 'platform', { ...was, value: 'darwin' }); try { return f(); } finally { Object.defineProperty(process, 'platform', was); } };

test('#9542 ISE\'s, Quartus\'s and Vivado\'s statuses in Portuguese, exactly', () => {
  const said = [
    [iseStatus(cfg({ mode: 'local' }), none), 'bash não encontrado (o script do fluxo, run.sh, precisa do bash)'],
    [onMac(() => iseStatus(cfg({ mode: 'local' }), all)), 'Xilinx ISE 14.7 não encontrado (procurou-se xst/ngdbuild/map/par/trce/bitgen no PATH e settings64.sh em /opt/Xilinx/14.7/ISE_DS, ~/Xilinx/14.7/ISE_DS, $XILINX). O Xilinx ISE não corre no macOS; use o modo docker ou ssh.'],
    [iseStatus(cfg({ mode: 'docker' }), none), "comando 'docker' não encontrado"],
    [iseStatus(cfg({ mode: 'docker' }), all), 'nenhuma imagem Docker configurada (docker.image)'],
    [iseStatus(cfg({ mode: 'docker', docker: { image: 'ise:14.7' } }), { ...all, dockerImage: { present: false } }),
      "a imagem Docker 'ise:14.7' não está neste computador (docker image inspect falhou). Construa-a ou descarregue-a; o Silinx nunca descarrega imagens."],
    [iseStatus(cfg({ mode: 'ssh' }), none), 'ssh não encontrado'],
    [iseStatus(cfg({ mode: 'ssh' }), { ise: {}, helpers: { ssh: 'x' } }), 'tar não encontrado (usado para copiar a pasta de build por ssh)'],
    [iseStatus(cfg({ mode: 'ssh' }), all), 'nenhuma máquina ssh configurada (ssh.host)'],
    [iseStatus(cfg({ mode: 'ssh', ssh: { host: 'box', user: 'me', image: 'ise:14.7' } }), all), 'máquina remota me@box (imagem Docker ise:14.7)'],
    [vivadoStatus(cfg({ vivado: { mode: 'docker' } }), all), 'nenhuma imagem Docker do Vivado configurada (vivado.image)'],
    [quartusStatus(cfg({ quartus: { mode: 'nope' } }), all), "modo do Quartus desconhecido 'nope'"],
  ];
  assert.deepEqual(said.map(([s]) => t(s.reason)), said.map(([, pt]) => pt));
  assert.match(portuguese(onMac(() => quartusStatus(cfg({ quartus: { mode: 'local' } }), all)).reason), /^Intel Quartus Prime não encontrado \(procurou-se quartus_sh no PATH e em .+\)\. O Quartus não corre no macOS; use o modo docker ou ssh\.$/);
  assert.match(portuguese(onMac(() => vivadoStatus(cfg({ vivado: { mode: 'local' } }), all)).reason), /^AMD Vivado não encontrado \(procurou-se vivado no PATH e settings64\.sh em .+\)\. O Vivado não corre no macOS; use o modo docker ou ssh\.$/);
  // (how to set each up)
  for (const [k, h] of [...Object.entries(HELP), ...Object.entries(QUARTUS_HELP), ...Object.entries(VIVADO_HELP)]) if (h !== HELP.silinx) assert.match(portuguese(h), /^(Instale|Defina) /, k);
});

test('#9542 what needs the tool, and its reason, in Portuguese, exactly', async () => {
  const said = [
    ['Build needs arduino-cli on the local server: arduino-cli not found (install it and its Arduino AVR core: arduino-cli core install arduino:avr)',
      'Construir precisa do arduino-cli no servidor local: arduino-cli não encontrado (instale-o, com o seu core Arduino AVR: arduino-cli core install arduino:avr)'],
    ["Run PS Program needs OpenOCD on the local server: OpenOCD not found (install it: on the PATH or in config.json's paths.openocd; Silinx does not install it)",
      'Correr o Programa do PS precisa do OpenOCD no servidor local: OpenOCD não encontrado (instale-o: no PATH ou em paths.openocd do config.json; o Silinx não o instala)'],
    ["its programming needs OpenOCD on the local server: OpenOCD not found (install it: on the PATH or in config.json's paths.openocd; Silinx does not install it); or program it from the browser, over WebUSB",
      'a sua programação precisa do OpenOCD no servidor local: OpenOCD não encontrado (instale-o: no PATH ou em paths.openocd do config.json; o Silinx não o instala); ou programe-a a partir do navegador, por WebUSB'],
    ["its programming needs MPLAB IPE on the local server: config.json's paths.ipecmd (/x) is not MPLAB IPE's ipecmd; or load its pic/x.hex with MPLAB IPE",
      'a sua programação precisa do MPLAB IPE no servidor local: paths.ipecmd do config.json (/x) não é o ipecmd do MPLAB IPE; ou carregue o seu pic/x.hex com o MPLAB IPE'],
    ['AMD Vivado not available (docker mode): ssh not found. Configure it in Toolchain Settings (vivado in ~/.silinx/config.json, PUT /api/toolchain), or run /w/a b/run.sh on a machine with Vivado.',
      'AMD Vivado não disponível (modo docker): ssh não encontrado. Configure-o nas Definições da Toolchain (vivado em ~/.silinx/config.json, PUT /api/toolchain), ou corra /w/a b/run.sh numa máquina com o Vivado.'],
    // (the reason's own last full stop, one with the line's)
    ['Xilinx ISE not available (local mode): Xilinx ISE 14.7 not found (looked for xst on PATH and settings64.sh under /opt/x). Configure it in Toolchain Settings.',
      'Xilinx ISE não disponível (modo local): Xilinx ISE 14.7 não encontrado (procurou-se xst no PATH e settings64.sh em /opt/x). Configure-o nas Definições da Toolchain.'],
    ['Xilinx ISE not available (local mode): Xilinx ISE 14.7 not found (looked for xst on PATH and settings64.sh under /opt/x). Xilinx ISE does not run natively on macOS; use the docker or ssh mode. Configure it in Toolchain Settings.',
      'Xilinx ISE não disponível (modo local): Xilinx ISE 14.7 não encontrado (procurou-se xst no PATH e settings64.sh em /opt/x). O Xilinx ISE não corre no macOS; use o modo docker ou ssh. Configure-o nas Definições da Toolchain.'],
    ['Hint: Install git (https://git-scm.com) and start Silinx again.', 'Sugestão: Instale o git (https://git-scm.com) e inicie o Silinx de novo.'],
    ['Intel Quartus Prime not available (ssh mode): ssh not found', 'Intel Quartus Prime não disponível (modo ssh): ssh não encontrado'],
    ['Process failed: its firmware needs arduino-cli on the local server: arduino-cli 1.1 found, without its Arduino AVR core (arduino-cli core install arduino:avr)',
      'O processo falhou: o seu firmware precisa do arduino-cli no servidor local: arduino-cli 1.1 encontrado, sem o seu core Arduino AVR (arduino-cli core install arduino:avr)'],
    ['Programming FPGA failed: openFPGALoader not found on PATH. Install it or set its path in the toolchain settings.',
      'A programação de FPGA falhou: openFPGALoader não encontrado no PATH. Instale-o ou defina o seu caminho nas definições da toolchain.'],
    ['Toolchain settings saved (docker: no docker image configured (docker.image)).', 'Definições da Toolchain guardadas (docker: nenhuma imagem Docker configurada (docker.image)).'],
    ['Identify uno: its sign needs OpenOCD on the local server: ssh not found', 'Identificar uno: o seu sinal precisa do OpenOCD no servidor local: ssh não encontrado'],
    ['Program Device: nuc: the local server cannot program it: neither mspdebug nor MSP430Flasher found (install one: on the PATH or in config.json\'s paths.mspdebug or paths.msp430flasher; Silinx installs neither)',
      `${t('Program Device')}: nuc: o servidor local não a pode programar: nem o mspdebug nem o MSP430Flasher encontrados (instale um deles: no PATH ou em paths.mspdebug ou paths.msp430flasher do config.json; o Silinx não instala nenhum)`],
    ['nuc: the local server has no OpenOCD (ssh not found): program it from this browser?', 'nuc: o servidor local não tem o OpenOCD (ssh não encontrado): programá-la a partir deste navegador?'],
  ];
  assert.deepEqual(said.map(([en]) => t(en)), said.map(([, pt]) => pt));
  // (XC16's two places, the real answer: neither this computer nor the ISE machine)
  const x = await detectXc16({ xc16: { mode: 'ssh' }, ssh: {} });
  assert.equal(x.reason, "not used (config.json's xc16.mode is ssh); no ISE machine (no ssh host in the toolchain settings)");
  assert.equal(t(x.reason), 'não usado (xc16.mode do config.json é ssh); nenhuma máquina do ISE (sem máquina ssh nas definições da toolchain)');
  // (a device's, by the Silinx toolchain)
  assert.equal(portuguese(openStatus({ part: 'xc7k70t', package: 'fbg676', speed: '-1' }).reason),
    'a toolchain Silinx não tem back end para o XC7K70T (Kintex-7): implementa-o o AMD Vivado (Ferramenta de Síntese: Vivado, no servidor local)');
});

test('#9542 a job\'s line that says one is drawn in the interface\'s language; a tool\'s own is not', () => {
  const src = fs.readFileSync(path.join(ROOT, 'web', 'js', 'console.js'), 'utf8');
  const lines = src.slice(src.indexOf('const TOOL_LINES = [') + 'const TOOL_LINES = '.length, src.indexOf('];', src.indexOf('const TOOL_LINES')) + 1);
  const own = (l) => new Function(`return ${lines}`)().some((re) => re.test(l));
  // every error of the sources that a job ends with ("ERROR: <it>", a bench's device named first: "ERROR: uno: <it>")
  const REQUEST = /^(?:git|gh|x1) is not installed \(|your repositories are|was not found on this computer|Try it a PIC24's or a dsPIC33's C|a real board's serial/;   // (a request's: no job's line)
  const jobs = toolMessages(sample).filter((m) => !m.reason).flatMap((m) => m.texts).filter((x) => !REQUEST.test(x) && !/ was not found on this computer/.test(x));
  assert.ok(jobs.length > 30, `${jobs.length}`);
  assert.deepEqual(jobs.map((x) => (/^(ERROR: |NOTE: |\w+ is not available in mode )/.test(x) ? x : `ERROR: ${x}`)).filter((l) => !own(l)), []);
  for (const l of ['ERROR: uno: its upload needs arduino-cli on the local server: ssh not found', '  uno: failed, uno/x.hex: its upload needs arduino-cli on the local server: ssh not found']) {
    assert.ok(own(l), l);
    portuguese(l.replace(/^ERROR: /, ''));
  }
  for (const l of ['bash: line 3: xst: command not found', "x.ino:3:1: error: 'foo' was not declared in this scope", 'ERROR: File not found: x.vhd', 'Library foo.h not found', 'WARNING: the design needs more memory on this computer']) assert.ok(!own(l), l);
});

test('#9542 the flow scripts\' own words when the tool is missing where they run', () => {
  // (every module of server/ read, so that a script moved to another is not lost, #11022; the tools exactly)
  const tools = [];
  for (const f of fs.readdirSync(path.join(ROOT, 'server')).filter((x) => x.endsWith('.js')))
    for (const m of fs.readFileSync(path.join(ROOT, 'server', f), 'utf8').matchAll(/echo "ERROR: ([^"]+ not found\. [^"]+)" >&2/g)) { portuguese(m[1]); tools.push(m[1].split(' not found. ')[0]); }
  assert.deepEqual(tools.sort(), ['AMD Vivado (vivado)', 'Intel Quartus Prime (quartus_sh)', 'Xilinx ISE tools (xdl)', 'Xilinx ISE tools (xst)']);
});

test('#9542 the MCP server\'s lines stay in English: it reads no dictionary', () => {
  for (const f of fs.readdirSync(path.join(ROOT, 'server')).filter((x) => x.endsWith('.js'))) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'server', f), 'utf8'), /i18n-tools/, f);
});

test('#5501 the user\'s QEMU, a bench device\'s engine, in Portuguese, exactly', () => {
  const idf = 'idf_tools.py install qemu-xtensa', x = 'qemu-system-xtensa';
  for (const [en, pt] of [
    [`${x}: config.json's path (paths["${x}"]) is no program's absolute path`, `${x}: o caminho do config.json (paths["${x}"]) não é o caminho absoluto de um programa`],
    ['qemu-system-arm not found (install QEMU from qemu.org/download)', 'qemu-system-arm não encontrado (instale o QEMU de qemu.org/download)'],
    [`${x} not found (install Espressif's QEMU: ${idf})`, `${x} não encontrado (instale o QEMU da Espressif: ${idf})`],
    [`${x} found (/a b/q), but it does not say its version (exit code 3)`, `${x} encontrado (/a b/q), mas não diz a sua versão (código de saída 3)`],
    [`${x} 11.2.0 found (/b/q) is not Espressif's: it has no ESP32 (install Espressif's QEMU: ${idf})`, `${x} 11.2.0 encontrado (/b/q) não é o da Espressif: não tem o ESP32 (instale o QEMU da Espressif: ${idf})`],
    [`${x} 9.2.2, Espressif's`, `${x} 9.2.2, da Espressif`],
    ['qemu-system-arm 11.2.0 installed here', 'qemu-system-arm 11.2.0 instalado aqui'],
  ]) assert.equal(portuguese(en), pt);
});
