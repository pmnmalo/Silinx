// Portuguese strings of the open families' Configure Target Device (#2298: web/js/program-open.js, the iCE40's SPI flash, the
// ECP5's and the Gowin's SRAM), merged into the dictionary of i18n.js. The family's name, the board's USB chip and the file's
// extension are kept as they are.
export const PROGRAM_PT = {
  'SPI flash': 'Flash SPI',   // (the target, in its page's status line, #8954)
  'Flash programmed: the FPGA loads the design.': 'Flash programada: a FPGA carrega o projeto.',
  'FPGA programmed: the design runs until the board is powered off.': 'FPGA programada: o projeto corre até a placa ser desligada.',
  'not from the browser yet: the local server\'s openFPGALoader (silinx serve)': 'ainda não a partir do navegador: o openFPGALoader do servidor local (silinx serve)',
  'The on-board FT2232H: the .bin written into the SPI flash, which the FPGA then loads (and at every power-up).': 'O FT2232H da placa: o .bin escrito na flash SPI, que a FPGA depois carrega (e sempre que é ligada).',
  // (#6200: the STEP-MXO2's programmer, a module on its JTAG header)
  'The STEP-FT232H module on the JTAG header P3 (the board\'s micro USB powers it alone): the .bit loaded into the FPGA\'s SRAM, until the board is powered off.':
    'O módulo STEP-FT232H no conector JTAG P3 (a micro USB da placa só a alimenta): o .bit carregado na SRAM da FPGA, até a placa ser desligada.',
};

export const PROGRAM_PT_PATTERNS = [
  // (a Digilent board whose USB endpoints the browser's Adept driver does not know, core/adept.js, #8000)
  [/^((?:ERROR: )?(?:Adept USB: )?)the board's USB endpoints are not those of a Digilent Adept that Silinx knows \(found (.+)\): nothing was sent to it$/,
    (m, p, l) => `${p}os endpoints USB da placa não são os de um Digilent Adept que o Silinx conheça (encontrados: ${l === 'none' ? 'nenhum' : l}): nada lhe foi enviado`],
  [/^the board's USB \((\S+)\), from the browser \(WebUSB\)$/, 'a USB da placa ($1), a partir do navegador (WebUSB)'],
  [/^openFPGALoader, through the board's USB \((\S+)\)$/, 'openFPGALoader, pela USB da placa ($1)'],
  [/^its programmer \((\S+)\), from the browser \(WebUSB\)$/, 'o seu programador ($1), a partir do navegador (WebUSB)'],
  [/^openFPGALoader, through its programmer \((\S+)\)$/, 'openFPGALoader, pelo seu programador ($1)'],
  [/^Configuration file \((\.\w+)\):$/, 'Ficheiro de configuração ($1):'],
  [/^No (\.\w+) yet — run "Generate Programming File" first\.$/, 'Ainda não há $1 — execute primeiro "Generate Programming File".'],
  [/^Writes the (\.\w+) into the board's SPI flash: the FPGA loads it, and again at every power-up\.$/, 'Escreve o $1 na flash SPI da placa: a FPGA carrega-o, e de novo sempre que é ligada.'],
  [/^Loads the (\.\w+) into the FPGA's SRAM: the design runs until the board is powered off\.$/, 'Carrega o $1 na SRAM da FPGA: o projeto corre até a placa ser desligada.'],
  [/^The on-board (.+?) \(JTAG\): the (\.\w+) loaded into the FPGA's SRAM, until the board is powered off\.$/, 'O $1 da placa (JTAG): o $2 carregado na SRAM da FPGA, até a placa ser desligada.'],
  // (an adepttool of before #9550, server/adepttool-usb.js)
  [/^WARNING: the adepttool installed uses the Basys2's USB endpoints on every board, and another board may not answer: install it again with (\S+)$/,
    'WARNING: o adepttool instalado usa os endpoints USB da Basys2 em todas as placas, e outra placa pode não responder: instale-o de novo com $1'],
  // (a Nexus's .bit read whole first, core/nexus-bitstream.js; several boards connected, core/bench-program.js, #9212, #9356)
  [/^(?:(\S.*\.bit): )?the bitstream is cut short \((\d+) bytes\): generate it again$/, (m, f, n) => `${f ? `${f}: ` : ''}o bitstream está cortado (${n} bytes): gere-o de novo`],
  [/^(?:(\S.*\.bit): )?the bitstream is damaged \((.+) at byte (\d+)\): generate it again$/, (m, f, w, n) => `${f ? `${f}: ` : ''}o bitstream está danificado (byte ${n}: ${w.replace(/^the CRC of frame (\d+)$/, 'o CRC da trama $1')}): gere-o de novo`],
  [/^(\d+) devices of the board's USB kind are connected \((.+)\) and (\S+) would (program|use) the first one it finds: connect only the board to (?:program|use)$/,
    (m, n, l, tool, act) => `estão ligados ${n} dispositivos USB do tipo do da placa (${l}) e o ${tool} ${act === 'use' ? 'usaria' : 'programaria'} o primeiro que encontrasse: ligue só a placa a ${act === 'use' ? 'usar' : 'programar'}`],
];
