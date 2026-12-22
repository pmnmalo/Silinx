// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Portuguese of why a tool is not there (#9542): each reason the server gives when a build, a run or a programming cannot
// start because its tool is missing (server/toolchain.js, vivado.js, quartus.js, avr-compile.js, xc16-compile.js,
// zynq-ps-compile.js, zynq-ps-run.js, pic24-program.js, msp430-program.js, programmer.js, image-remote.js…), and the lines
// that carry one. A tool's name, a path and a setting's name stay as they are; a tool's own message as it wrote it.
// test/i18n-tools.test.js reads server/ and fails for a new one that is not here. Loaded after start-up, merged into the
// dictionary of i18n.js (lateDictionaries).
import { t } from './i18n.js';   // (read only inside the patterns' functions: no cycle at load time)

// a reason inside a line: whole, else each of the two a compiler with two places gives (this computer's; the ISE machine's)
const why = (r) => { const pt = t(r); return pt !== r ? pt : r.split('; ').map((x) => t(x)).join('; '); };
const PLACE = { 'on the local server': 'no servidor local', 'on the local server or the ISE machine': 'no servidor local ou na máquina do ISE' };
const NEEDS = { 'its firmware': 'o seu firmware', 'its programming': 'a sua programação', 'its sign': 'o seu sinal', Build: 'o Construir', 'Run PS Program': 'Executar o Programa do PS',
  'Compile PS Program': 'Compilar o Programa do PS', "Try it a PIC24's C": 'Experimentar o C de um PIC24' };
const TOOL = { 'mspdebug or MSP430Flasher': 'mspdebug ou do MSP430Flasher' };
const OTHERWISE = [[/^program it from the browser, over (WebUSB|Web Serial)$/, 'programe-a a partir do navegador, por $1'], [/^load its (\S+) with (UniFlash|MPLAB IPE)$/, 'carregue o seu $1 com o $2']];
const otherwise = (o) => OTHERWISE.reduce((s, [re, pt]) => s.replace(re, pt), o);
const onMac = (n) => (n ? ` O ${n} não corre em macOS; use o modo docker ou ssh.` : '');

export const TOOLS_PT = {
  'bash not found (the flow script run.sh needs bash)': 'bash não encontrado (o script do fluxo, run.sh, precisa do bash)',
  'ssh not found': 'ssh não encontrado',
  'tar not found (used to copy the build directory over ssh)': 'tar não encontrado (usado para copiar a pasta de construção por ssh)',
  'docker not found on this computer': 'docker não encontrado neste computador',
  'no ssh host configured (ssh.host)': 'nenhuma máquina ssh configurada (ssh.host)',
  'no ISE machine (no ssh host in the toolchain settings)': 'nenhuma máquina do ISE (nenhuma máquina ssh nas definições da toolchain)',
  'ISE tools found on PATH': 'ferramentas do ISE encontradas no PATH',
  'Vivado found on PATH': 'Vivado encontrado no PATH',
  'arduino-cli not found (install it and its Arduino AVR core: arduino-cli core install arduino:avr)':
    'arduino-cli não encontrado (instale-o e ao seu core Arduino AVR: arduino-cli core install arduino:avr)',
  "OpenOCD not found (install it: on the PATH or in config.json's paths.openocd; Silinx does not install it)":
    'OpenOCD não encontrado (instale-o: no PATH ou em paths.openocd do config.json; o Silinx não o instala)',
  "MPLAB IPE's ipecmd not found (install MPLAB X IDE with MPLAB IPE: its ipecmd on the PATH, in MPLAB X's folder, or in config.json's paths.ipecmd; Silinx does not install it)":
    'ipecmd do MPLAB IPE não encontrado (instale o MPLAB X IDE com o MPLAB IPE: o seu ipecmd no PATH, na pasta do MPLAB X ou em paths.ipecmd do config.json; o Silinx não o instala)',
  "neither mspdebug nor MSP430Flasher found (install one: on the PATH or in config.json's paths.mspdebug or paths.msp430flasher; Silinx installs neither)":
    'nem o mspdebug nem o MSP430Flasher encontrados (instale um: no PATH ou em paths.mspdebug ou paths.msp430flasher do config.json; o Silinx não instala nenhum)',
  "no XC16 installed here (MPLAB XC16: its bin folder on the PATH or in config.json's paths.xc16)":
    'nenhum XC16 instalado aqui (MPLAB XC16: a sua pasta bin no PATH ou em paths.xc16 do config.json)',
  "config.json's paths.xc16 is not a bin folder of XC16 (its xc16-gcc and xc16-bin2hex)": 'paths.xc16 do config.json não é uma pasta bin do XC16 (os seus xc16-gcc e xc16-bin2hex)',
  "a real board's serial port needs arduino-cli on the local server (its monitor opens the port; install it from arduino.cc)":
    'a porta série de uma placa real precisa do arduino-cli no servidor local (o seu monitor abre a porta; instale-o a partir de arduino.cc)',
  "its programming needs arduino-cli on the local server (its monitor opens the board's serial port; install it from arduino.cc); or program it from the browser, over Web Serial":
    'a sua programação precisa do arduino-cli no servidor local (o seu monitor abre a porta série da placa; instale-o a partir de arduino.cc); ou programe-a a partir do navegador, por Web Serial',
  'iMPACT not found: install ISE 14.7 / LabTools locally (programming needs local USB access), or put impact on PATH.':
    'iMPACT não encontrado: instale o ISE 14.7 / LabTools neste computador (a programação precisa de acesso à USB local) ou ponha o impact no PATH.',
  'PROM programming uses adepttool, which is not installed: run scripts/install-adepttool.sh': 'a programação da PROM usa o adepttool, que não está instalado: execute scripts/install-adepttool.sh',
  'The capture reads the board through adepttool, which is not installed: run scripts/install-adepttool.sh.':
    'A captura lê a placa através do adepttool, que não está instalado: execute scripts/install-adepttool.sh.',
  "openFPGALoader's spiOverJtag bitstreams were not found: install openFPGALoader (make install), or set OPENFPGALOADER_SOJ_DIR to its spiOverJtag/ folder before starting Silinx.":
    'os bitstreams spiOverJtag do openFPGALoader não foram encontrados: instale o openFPGALoader (make install) ou defina OPENFPGALOADER_SOJ_DIR como a sua pasta spiOverJtag/ antes de iniciar o Silinx.',
  "the USB-Blaster II's firmware (Quartus's blaster_6810.hex) was not found with a local Quartus: openFPGALoader loads it only if it was built with its folder (BLASTERII_PATH), or once Quartus's driver has.":
    'o firmware do USB-Blaster II (o blaster_6810.hex do Quartus) não foi encontrado com um Quartus local: o openFPGALoader só o carrega se foi compilado com a sua pasta (BLASTERII_PATH), ou depois de o driver do Quartus o ter carregado.',
  "not used (Silinx's XC16 builds)": 'não usado (o XC16 do Silinx constrói)',
  // the user's editor (Open in Editor)
  'Open in editor is turned off in the configuration (config.json: "editor": "off")': 'Abrir no editor está desligado na configuração (config.json: "editor": "off")',
  'the Silinx server runs on another computer: its editor would open there': 'o servidor do Silinx corre noutro computador: o editor abriria lá',
  'git is not installed (or not on the PATH)': 'o git não está instalado (ou não está no PATH)',
  'Install git (https://git-scm.com) and start Silinx again.': 'Instale o git (https://git-scm.com) e inicie o Silinx de novo.',
  "your repositories are not listed: GitHub's command line (gh) is not installed": 'os seus repositórios não são listados: a linha de comandos do GitHub (gh) não está instalada',
};

export const TOOLS_PT_PATTERNS = [
  [/^Xilinx ISE 14\.7 not found \(looked for (\S+) on PATH and settings64\.sh under (.+)\)\.(?: (Xilinx ISE) does not run natively on macOS; use the docker or ssh mode\.)?$/,
    (m, x, d, mac) => `Xilinx ISE 14.7 não encontrado (procurados ${x} no PATH e settings64.sh em ${d}).${onMac(mac)}`],
  [/^Intel Quartus Prime not found \(looked for quartus_sh on PATH and under (.+)\)\.(?: (Quartus) does not run on macOS; use the docker or ssh mode\.)?$/,
    (m, d, mac) => `Intel Quartus Prime não encontrado (procurado quartus_sh no PATH e em ${d}).${onMac(mac)}`],
  [/^AMD Vivado not found \(looked for vivado on PATH and settings64\.sh under (.+)\)\.(?: (Vivado) does not run on macOS; use the docker or ssh mode\.)?$/,
    (m, d, mac) => `AMD Vivado não encontrado (procurados vivado no PATH e settings64.sh em ${d}).${onMac(mac)}`],
  [/^'(.+)' command not found$/, "comando '$1' não encontrado"],
  [/^command not found: (.+)$/, 'comando não encontrado: $1'],
  [/^no (?:(Quartus|Vivado) )?docker image configured \((\S+)\)$/, (m, w, k) => `nenhuma imagem docker${w ? ` do ${w}` : ''} configurada (${k})`],
  [/^docker image '(.+)' not present locally \(docker image inspect failed\)\. Build (or pull )?it yourself; Silinx never pulls images\.$/,
    (m, i, pull) => `a imagem docker '${i}' não está neste computador (docker image inspect falhou). Construa-a${pull ? ' ou descarregue-a' : ''} você mesmo; o Silinx nunca descarrega imagens.`],
  [/^unknown (?:(Quartus|Vivado) )?mode '(.*)'$/, (m, w, x) => `modo${w ? ` do ${w}` : ''} desconhecido '${x}'`],
  // (there: what Toolchain Settings and its console line say in the same place)
  [/^(ISE|Vivado) found via (.+)$/, '$1 encontrado por $2'],
  [/^Quartus found in (.+)$/, 'Quartus encontrado em $1'],
  [/^docker image (\S+)$/, 'imagem docker $1'],
  [/^remote host (\S+)(?: \(docker image (\S+)\))?$/, (m, x, i) => `máquina remota ${x}${i ? ` (imagem docker ${i})` : ''}`],
  [/^the ssh host(?: \(docker image (\S+)\))?$/, (m, i) => `a máquina ssh${i ? ` (imagem docker ${i})` : ''}`],
  // the compilers and the programmers
  [/^arduino-cli (?:(\S+) )?found, without its Arduino AVR core \((.+)\)$/, (m, v, c) => `arduino-cli ${v ? `${v} ` : ''}encontrado, sem o seu core Arduino AVR (${c})`],
  [/^config\.json's paths\.ipecmd \((.+)\) is not MPLAB IPE's ipecmd$/, 'paths.ipecmd do config.json ($1) não é o ipecmd do MPLAB IPE'],
  [/^not used \(config\.json's (\S+) is (\w+)\)$/, 'não usado ($1 do config.json é $2)'],
  [/^config\.json's (\S+) is not an image's name$/, '$1 do config.json não é o nome de uma imagem'],
  [/^XC16 (?:(\S+) )?installed here, without the (\S+)'s linker script \(its PIC24F support\)$/, (m, v, p) => `XC16 ${v ? `${v} ` : ''}instalado aqui, sem o linker script do ${p} (o seu suporte do PIC24F)`],
  [/^(.+) did not run \(arm-none-eabi-gcc --version: exit code (-?\w+)\)$/, '$1 não correu (arm-none-eabi-gcc --version: código de saída $2)'],
  [/^the image (\S+) is not in this computer's Docker$/, 'a imagem $1 não está no Docker deste computador'],
  [/^this computer's Docker did not answer \(docker image inspect: (?:exit code (-?\w+)|(.+))\)$/,
    (m, c, e) => `o Docker deste computador não respondeu (docker image inspect: ${c ? `código de saída ${c}` : t(e)})`],
  [/^(\S+) not found on PATH(?: \(configured path (.+) is not executable\))?\. Install it or set its path in the toolchain settings\.$/,
    (m, x, p) => `${x} não encontrado no PATH${p ? ` (o caminho configurado, ${p}, não é executável)` : ''}. Instale-o ou defina o seu caminho nas definições da toolchain.`],
  [/^adepttool is not installed \(expected (.+) and (.+)\)\. Run scripts\/install-adepttool\.sh\.$/, 'o adepttool não está instalado (esperados $1 e $2). Execute scripts/install-adepttool.sh.'],
  [/^(\S+) is not installed: npm install (\S+)$/, 'o $1 não está instalado: npm install $2'],
  [/^(.+) was not found on this computer \(its '(.+)' command\): install it, or put its command on PATH$/, "o $1 não foi encontrado neste computador (o seu comando '$2'): instale-o ou ponha o seu comando no PATH"],
  [/^(.+) is not a program this server can run$/, '$1 não é um programa que este servidor possa executar'],
  // a flow's script on a machine with no such tool (run.sh's own words)
  [/^(Xilinx ISE tools|Intel Quartus Prime|AMD Vivado) \((\w+)\) not found\. Put (.+) on PATH or set (\w+) to (?:its )?(\S+)\.$/,
    (m, w, x, p, v, f) => `${w === 'Xilinx ISE tools' ? 'ferramentas do Xilinx ISE' : w} (${x}) não ${w === 'Xilinx ISE tools' ? 'encontradas' : 'encontrado'}. Ponha ${p.replace(/^its /, 'o seu ')} no PATH ou defina ${v} como ${f === 'it' ? 'essa pasta' : `o seu ${f}`}.`],
  // the lines that carry a reason
  [/^Toolchain settings saved \(([^:]+): (.+)\)\.$/, (m, k, r) => `Definições da Toolchain guardadas (${k}: ${t(r)}).`],
  [/^(its firmware|its programming|its sign|Build|Run PS Program|Compile PS Program|Try it a PIC24's C) needs (.+?) (on the local server(?: or the ISE machine)?): ([\s\S]+?)(?:; or ((?:program it from the browser, over|load its \S+ with) .+))?$/,
    (m, w, x, p, r, o) => `${NEEDS[w]} precisa do ${TOOL[x] ?? x} ${PLACE[p]}: ${why(r)}${o ? `; ou ${otherwise(o)}` : ''}`],
  [/^([A-Za-z]\w*): ((?:its (?:firmware|programming|sign|upload) needs|an STM32 node's Build needs) [\s\S]+)$/, (m, id, e) => `${id}: ${t(e)}`],
  [/^Silinx toolchain not available for (.+?): ([\s\S]+)$/, (m, d, r) => `a Toolchain Silinx não está disponível para ${d === 'this device' ? 'este dispositivo' : d}: ${why(r)}`],
  [/^the Silinx toolchain cannot implement this design: ([\s\S]+?)(\.?)$/, (m, r, d) => `a Toolchain Silinx não pode implementar este projeto: ${why(r)}${d}`],
  [/^ISE is not available in mode '(\w+)': ([\s\S]+)$/, (m, k, r) => `o ISE não está disponível no modo '${k}': ${why(r)}`],
  [/^(Xilinx ISE|Intel Quartus Prime|AMD Vivado) not available \((\w+) mode\): ([\s\S]+)\. Configure it (?:in Toolchain Settings|via the Toolchain settings)(?: \((?:(vivado|quartus) in ~\/\.silinx\/config\.json, )?PUT \/api\/toolchain\), or run (.+) on a machine with (.+?))?\.$/,
    // (its reason's last full stop is taken off by the server: its translation is looked up with it and without)
    (m, w, k, r, key, f, x) => { const s = t(`${r}.`), pt = s !== `${r}.` ? s.replace(/\.$/, '') : why(r);
      return `${w} não disponível (modo ${k}): ${pt}. Configure-o nas Definições da Toolchain${f ? ` (${key ? `${key} em ~/.silinx/config.json, ` : ''}PUT /api/toolchain) ou execute ${f} numa máquina com o ${x}` : ''}.`; }],
  [/^(Intel Quartus Prime|AMD Vivado) not available \((\w+) mode\): ([\s\S]+)$/, (m, w, k, r) => `${w} não disponível (modo ${k}): ${why(r)}`],
];
