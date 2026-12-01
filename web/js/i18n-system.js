// Portuguese strings of the System editor (web/js/system-editor.js, system-side.js, system-draw.js, system-open.js,
// design-system.js, system-folders-ui.js, #4700; merged into the dictionary of i18n.js). The core's edit and check messages are said in the
// console as the MCP server says them.
import { t } from './i18n.js';   // (an error's own text, read only inside its pattern's function: no cycle at load time)
// a System run's name: Emulate / Simulate Bench, or Emulate / Simulate Node <id> (#6274)
const runName = n => { const m = /^(Emulate|Simulate) Node (\S+)$/.exec(n); return m ? `${t(`${m[1]} Node`)} ${m[2]}` : t(n); };

export const SYSTEM_PT = {
  // toolbar
  'Arduino Uno': 'Arduino Uno', 'Arduino Nano': 'Arduino Nano', 'ESP32-WROOM-32, MicroPython (behavioural)': 'ESP32-WROOM-32, MicroPython (comportamental)', 'Terminal': 'Terminal', 'Link': 'Ligação',
  'Click the canvas to add an FPGA node: a module of the project on a board': 'Clique na tela para acrescentar um nó FPGA: um módulo do projeto numa placa',
  'Click the canvas to add an Arduino Uno': 'Clique na tela para acrescentar um Arduino Uno', 'Click the canvas to add an Arduino Nano': 'Clique na tela para acrescentar um Arduino Nano',
  'ESP32': 'ESP32', 'Click the canvas to add an ESP32 DevKitC: MicroPython, behavioural, its program a .py': 'Clique na tela para acrescentar uma ESP32 DevKitC: MicroPython, comportamental, o seu programa um .py',   // (#5495)
  'Pico': 'Pico', 'Click the canvas to add a Raspberry Pi Pico: an RP2040 running MicroPython, its program a .py': 'Clique na tela para acrescentar um Raspberry Pi Pico: um RP2040 com MicroPython, o seu programa um .py',   // (#5494)
  'Program (.py)': 'Programa (.py)', 'a .py of the project, run by MicroPython': 'um .py do projeto, corrido pelo MicroPython',
  'MQTT Broker': 'Broker MQTT', 'MQTT broker': 'broker MQTT', "Click the canvas to add an MQTT broker: the Pico Ws' messages, published and subscribed": 'Clique na tela para acrescentar um broker MQTT: as mensagens dos Pico W, publicadas e subscritas',   // (#5500)
  'Every client\'s MQTT link ends here': 'A ligação MQTT de cada cliente termina aqui', "Its link to an MQTT broker: its program's network and umqtt.simple": 'A sua ligação a um broker MQTT: o network e o umqtt.simple do seu programa',
  '+ MQTT': '+ MQTT', 'Add its MQTT interface: its link to a broker': 'Acrescentar a sua interface MQTT: a sua ligação a um broker',
  'MicroPython': 'MicroPython', 'CircuitPython': 'CircuitPython', 'the Python firmware the Pico runs': 'o firmware de Python que o Pico corre',   // (#5697)
  'a .py of the project, run by CircuitPython as its code.py': 'um .py do projeto, corrido pelo CircuitPython como o seu code.py',
  'Explorer 16/32': 'Explorer 16/32', 'Click the canvas to add an Explorer 16/32: a PIC24FJ1024GB610, its firmware a .hex': 'Clique na tela para acrescentar uma Explorer 16/32: um PIC24FJ1024GB610, o seu programa um .hex',
  'Click the canvas to add a serial terminal': 'Clique na tela para acrescentar um terminal série',
  'Click an interface, then an interface of another node of its kind': 'Clique numa interface e depois numa interface do mesmo tipo de outro nó',
  'Check the System for errors and warnings': 'Verificar erros e avisos do Sistema',
  // side panel
  'System': 'Sistema', 'Check Bench': 'Verificar a Bancada', 'View/Edit Bench': 'Ver/Editar Bancada',   // (the Processes pane, #5414)
  'View/Edit Drawing': 'Ver/Editar Desenho',   // (a System's FPGA module's, #5443)
  'Implement Bench': 'Implementar a Bancada', 'Synthesize': 'Sintetizar',   // (every FPGA node on its own board; a node's, #5446)
  'Build Plan': 'Plano de Construção', 'Build All': 'Construir Tudo',   // (the System's build plan and its nodes built, #5489)
  'Program All': 'Programar Tudo', 'Program Node': 'Programar Nó', 'Choose the Board': 'Escolher a Placa', 'Skip': 'Saltar',   // (its nodes on their boards, #5489)
  'No connected board was found by the local server.': 'O servidor local não encontrou nenhuma placa ligada.',   // (an Arduino over Web Serial, #5448)
  'Connected Boards': 'Placas Ligadas', 'USB id': 'Identificador USB', 'USB serial': 'Número de série USB',   // (its nodes' boards by their USB id, #5489)
  "vendor:product, hexadecimal (empty: the board's)": 'fabricante:produto, em hexadecimal (vazio: o da placa)',
  'its board told apart from another of the same kind': 'distingue a sua placa de outra do mesmo tipo',
  'CPU clock (MHz)': 'Relógio do CPU (MHz)', "FCLK0, the PL's clock (MHz)": 'FCLK0, o relógio da PL (MHz)',   // (a Zynq node's PS clocks, #5896)
  "its ARM PLL divided by 1 to 63, at most 667 MHz; empty: its board's": 'o seu PLL ARM dividido por 1 a 63, no máximo 667 MHz; vazio: o da placa',
  "the PL's clock from the PS: its IO PLL divided by two divisors; empty: its board's": 'o relógio da PL vindo do PS: o seu PLL de E/S dividido por dois divisores; vazio: o da placa',
  '+ PS UART': '+ UART do PS', 'PS UART': 'UART do PS',
  "Add its processing system's UART: the board's USB serial port, for a serial terminal": 'Acrescentar a UART do seu sistema de processamento: a porta série USB da placa, para um terminal série',
  "its PS's UART, the board's USB serial port: link it to a serial terminal": 'a UART do seu PS, a porta série USB da placa: ligue-a a um terminal série',
  'AXI4-Lite (Zynq PS)': 'AXI4-Lite (PS do Zynq)', 'Base address': 'Endereço base',   // (a register map on AXI4-Lite, #4688)
  "The base address of its 4 KB window on the PS's M_AXI_GP0 (0x40000000 to 0x7FFFF000)": 'O endereço base da sua janela de 4 KB no M_AXI_GP0 do PS (0x40000000 a 0x7FFFF000)',
  "Write the program's header of the map (its addresses, a read and a write for each register): an Arduino's in its node's folder, a Zynq PS's in its ps/": 'Escrever o cabeçalho do programa do mapa (os seus endereços, uma leitura e uma escrita por registo): o de um Arduino na pasta do seu nó, o do PS de um Zynq na sua ps/',
  'View Synthesis Report': 'Ver o Relatório de Síntese', 'View Static Timing Report': 'Ver o Relatório de Temporização Estática', 'System File:': 'Ficheiro do Sistema:',   // (a node's reports, #5632)
  'Compile PS Program': 'Compilar o Programa do PS', 'Run PS Program': 'Correr o Programa do PS',   // (a Zynq's, #4687)
  'Build': 'Construir', 'View Memory Report': 'Ver Relatório de Memória', 'A process is already running (use Stop to cancel it)': 'Já está um processo em curso (use Parar para o cancelar)',   // (a processor node's Implement: its program to its .hex, #5503, #6542)
  'Id': 'Identificador', 'Module': 'Módulo', 'Board': 'Placa', 'Variant': 'Variante', "(the board's)": '(a da placa)',
  'Firmware': 'Programa (firmware)', 'a .hex or an .elf of the project': 'um .hex ou um .elf do projeto', "a .hex of the project (XC16's)": 'um .hex do projeto (do XC16)', '(none)': '(nenhum)',
  '+ UART': '+ UART', '+ GPIO': '+ GPIO',
  'Add a UART interface: its TX and RX ports': 'Acrescentar uma interface UART: os portos TX e RX',
  'Add GPIO wires: their ports and direction': 'Acrescentar fios GPIO: os portos e a direção',
  "Add GPIO wires: the board's pins and their direction": 'Acrescentar fios GPIO: os pinos da placa e a direção',
  'TX (an output of the module)': 'TX (uma saída do módulo)', 'RX (an input of the module)': 'RX (uma entrada do módulo)',
  // an SPI bus (#5214)
  '+ SPI': '+ SPI', 'Add an SPI bus, the peripheral: its SCK, MOSI, MISO and SS ports': 'Acrescentar um barramento SPI, o periférico: os seus portos SCK, MOSI, MISO e SS',
  "Add the board's SPI bus, the master: SCK D13, MOSI D11, MISO D12, SS D10": 'Acrescentar o barramento SPI da placa, o mestre: SCK D13, MOSI D11, MISO D12, SS D10',
  'SCK (an input of the module)': 'SCK (uma entrada do módulo)', 'MOSI (an input)': 'MOSI (uma entrada)', 'MISO (an output)': 'MISO (uma saída)', 'SS (an input)': 'SS (uma entrada)',
  'SCK rate (Hz)': 'Ritmo do SCK (Hz)', 'Mode': 'Modo', "at least the program's: 125000 at SPI_CLOCK_DIV128": 'pelo menos o do programa: 125000 com SPI_CLOCK_DIV128',
  // an I²C bus (#5214)
  '+ I²C': '+ I²C', 'Add an I²C bus, the peripheral: its SCL port and its SDA, an inout port': 'Acrescentar um barramento I²C, o periférico: o seu porto SCL e o seu SDA, um porto inout',
  "Add the board's I²C bus (Wire), the master: SCL A5, SDA A4": 'Acrescentar o barramento I²C da placa (Wire), o mestre: SCL A5, SDA A4',
  "Add one of the board's SPI buses, the master: SPI1 (SCK GPIO14, MOSI GPIO13, MISO GPIO12, SS GPIO15) or SPI2 (GPIO18, GPIO23, GPIO19, GPIO5)": 'Acrescentar um dos barramentos SPI da placa, o mestre: SPI1 (SCK GPIO14, MOSI GPIO13, MISO GPIO12, SS GPIO15) ou SPI2 (GPIO18, GPIO23, GPIO19, GPIO5)',
  "Add one of the board's I²C buses, the master: I2C0 (SCL GPIO18, SDA GPIO19) or I2C1 (GPIO25, GPIO26)": 'Acrescentar um dos barramentos I²C da placa, o mestre: I2C0 (SCL GPIO18, SDA GPIO19) ou I2C1 (GPIO25, GPIO26)',
  "Add one of the board's SPI buses, the master: mikroBUS_A (SCK RG6, MOSI RG8, MISO RG7, SS RG9) or mikroBUS_B (RB0, RF8, RD2, RB2), where the program maps an SPI module": 'Acrescentar um dos barramentos SPI da placa, o mestre: mikroBUS_A (SCK RG6, MOSI RG8, MISO RG7, SS RG9) ou mikroBUS_B (RB0, RF8, RD2, RB2), onde o programa liga um módulo SPI',
  "Add the board's I²C bus (I2C1), the master: SCL RA14, SDA RA15": 'Acrescentar o barramento I²C da placa (I2C1), o mestre: SCL RA14, SDA RA15',
  'SCL (an input of the module)': 'SCL (uma entrada do módulo)', 'SDA (an inout port)': 'SDA (um porto inout)',
  'SCL rate (Hz)': 'Ritmo do SCL (Hz)', "at least the program's: 100000 with Wire": 'pelo menos o do programa: 100000 com Wire',
  'Baud': 'Débito (baud)', 'Frame': 'Trama', 'data bits, parity, stop bits: 8N1, 7E1…': 'bits de dados, paridade, bits de paragem: 8N1, 7E1…',
  'Pins': 'Pinos', "the module's ports, a bus's bit as led<0>": 'os portos do módulo, um bit de um barramento como led<0>', "the board's pins: D2, A0…": 'os pinos da placa: D2, A0…', "the board's pins: RA0, RD6…": 'os pinos da placa: RA0, RD6…',
  'Direction': 'Direção', 'in': 'in', 'out': 'out', 'Remove Interface': 'Remover Interface', 'Remove the interface and its link': 'Remover a interface e a sua ligação',
  // the simulation view (#4701)
  'Try the System out: its nodes run together, its links decoded, its waves': 'Experimentar o Sistema: os nós a correr juntos, as ligações descodificadas, as ondas',
  '▶ Run': '▶ Correr', '⏸ Pause': '⏸ Pausa', 'Run 100 ms': 'Correr 100 ms', 'Restart': 'Reiniciar', 'Waves': 'Ondas',
  'Run the System until Pause': 'Correr o Sistema até Pausa', 'Run the System for 100 ms': 'Correr o Sistema durante 100 ms',
  'Restart the System from time 0 (its modules compiled again)': 'Reiniciar o Sistema no tempo 0 (os módulos compilados de novo)',
  "Show the System's waves in the waveform viewer": 'Mostrar as ondas do Sistema no visualizador de formas de onda',
  'Type a line, Enter sends it': 'Escreva uma linha, Enter envia-a',
  'change(s)': 'alteração(ões)',
  // the Wiring view (#5216)
  'Wiring': 'Fios', "Show each link pin by pin, from one board's pin to the other's, with its levels": 'Mostrar cada ligação pino a pino, de um pino de uma placa ao da outra, com os seus níveis',
  'No wires: no link joins two resolved interfaces': 'Sem fios: nenhuma ligação junta duas interfaces resolvidas',
  // the System Emulator (#5212)
  // (a processor board's header pins as inputs, #5885: web/js/system-emu-pins.js)
  'Not driven': 'Não ligado', 'Held at 0': 'Fixo a 0', 'Held at 1': 'Fixo a 1', 'Push button to 0 (GND)': 'Botão de pressão para 0 (GND)',
  'Emulate': 'Emular', 'Emulate the System: its boards side by side, interactive, in real time': 'Emular a Bancada: as suas placas lado a lado, interativas, em tempo real',
  // (an FPGA node's constraints file, #5581: web/js/system-constraints-ui.js, web/js/system-side.js)
  'Its module\'s ports on its board\'s pins, written to its constraints file': 'As portas do seu módulo nos pinos da sua placa, escritas no seu ficheiro de restrições',
  'Each FPGA node\'s model:': 'O modelo de cada nó FPGA:',
  // (the System Emulator's toolbar, #5613: web/js/system-emu-view.js)
  'Run the System at its rate until Pause': 'Correr o Sistema ao seu ritmo até Pausa', 'Rate:': 'Ritmo:',
  'Advance one clock cycle of its FPGA node (a System of several: one step of its scheduler, 100 µs)': 'Avançar um ciclo de relógio do seu nó FPGA (num Sistema de vários: um passo do seu escalonador, 100 µs)',
  'Power-cycle the boards: restart the System from time 0 (its modules compiled again)': 'Desligar e ligar as placas: recomeçar o Sistema do tempo 0 (os seus módulos compilados de novo)',
  'The emulation\'s rate against real time': 'O ritmo da emulação face ao tempo real',
  // (the Simulate task's tree of a System, #5581: web/js/system-simulate-ui.js)
  'Simulate the bench: Simulate Bench runs its nodes together, a node\'s Simulate Node that node alone; the run opens here.': 'Simular a Bancada: Simular a Bancada corre os seus nós juntos, Simular o Nó de um nó corre esse nó sozinho; a execução abre aqui.',
  'Simulate Bench': 'Simular a Bancada', 'Simulate Node': 'Simular o Nó', 'Simulation Properties…': 'Propriedades da Simulação…',
  'Simulation Properties': 'Propriedades da Simulação', 'The nodes Simulate Bench runs:': 'Os nós que Simular a Bancada corre:',
  'Run time (ms):': 'Tempo de execução (ms):', 'Stimulus file:': 'Ficheiro de estímulos:',
  // (the Emulate task's tree of a System, #5581: web/js/system-emulate-ui.js)
  'Open Bench': 'Abrir a Bancada', 'Add Bench': 'Criar Bancada', 'Emulate Node': 'Emular o Nó', 'Emulation Properties…': 'Propriedades da Emulação…', 'Emulation Properties': 'Propriedades da Emulação',
  'The nodes Emulate Bench runs:': 'Os nós que Emular a Bancada corre:',
  'Emulate Bench': 'Emular a Bancada',
  'Terminals': 'Terminais', '☰ Terminals': '☰ Terminais', 'Show / hide the terminals panel': 'Mostrar / ocultar o painel dos terminais',
  'Collapse the terminals panel': 'Recolher o painel dos terminais', 'Expand the terminals panel': 'Expandir o painel dos terminais',
  // (a terminal joined to a real board over Web Serial, #5449: web/js/system-serial-ui.js)
  'Real Board…': 'Placa Real…', 'Disconnect': 'Desligar', 'Give the terminal back to the emulation': 'Devolver o terminal à emulação',
  "Join this terminal to a real board's USB serial port (Web Serial), at its link's baud and frame": 'Ligar este terminal à porta série USB de uma placa real (Web Serial), com o baud e a trama da sua ligação',
  'LED L (D13)': 'LED L (pino D13)', 'Power': 'Alimentação',
  // a Raspberry Pi Pico's (#5909)
  'LED (GP25)': 'LED (pino GP25)', 'RP2040, MicroPython (its firmware on rp2040js)': 'RP2040, MicroPython (o seu firmware no rp2040js)',
  // an Explorer 16/32 (#5484)
  'Potentiometer R6 (AN5): 0 to 3.3 V': 'Potenciómetro R6 (AN5): 0 a 3,3 V', 'Temperature sensor TC1047A (AN4), °C': 'Sensor de temperatura TC1047A (AN4), °C',
  'LCD 16x2 (the PMP: PMD0-7 RE0-RE7, RS RB15, E RD4)': 'LCD 16x2 (o PMP: PMD0-7 RE0-RE7, RS RB15, E RD4)',
  // a register map (#5288)
  'Register Map': 'Mapa de Registos', 'register map': 'mapa de registos', 'Generated from the register map': 'Gerado a partir do mapa de registos',
  '+ Register': '+ Registo', 'Add a register after the last one': 'Acrescentar um registo a seguir ao último', 'Remove the selected register': 'Remover o registo selecionado',
  'The bus the microcontroller reads and writes the registers on': 'O barramento em que o microcontrolador lê e escreve os registos',
  'Address': 'Endereço', 'The I²C address of the FPGA (7 bits: 0x08 to 0x77)': 'O endereço I²C da FPGA (7 bits: 0x08 a 0x77)',
  'Check the register map: its names, addresses, widths and resets': 'Verificar o mapa de registos: os nomes, endereços, larguras e valores iniciais',
  'Header': 'Cabeçalho',
  'Access': 'Acesso', 'Strobe': 'Impulso', 'A pulse <name>_wr, one clock cycle, when its last byte is written': 'Um impulso <nome>_wr, de um ciclo de relógio, quando o seu último byte é escrito',
  'Check Register Map': 'Verificar o Mapa de Registos',
  // the drawing
  'no interface': 'sem interface', 'Serial terminal': 'Terminal série', 'no circuit': 'sem circuito',
  // (a circuit node, #5215)
  'Circuit': 'Circuito', 'Click the canvas to add a circuit node: a circuit of the project between the boards, its boards the nodes their labels name': 'Clique na tela para acrescentar um nó circuito: um circuito do projeto entre as placas, as suas placas os nós que as suas etiquetas nomeiam',
  'a .circ.json of the project: its boards are the nodes their labels name': 'um .circ.json do projeto: as suas placas são os nós que as suas etiquetas nomeiam',
  'SPI clock (Hz)': 'Relógio SPI (Hz)', 'its SPI parts\' SCK (a Pmod AD1, DA2): its wires answer in a sixteenth of its period; empty: 3.125 MHz': 'o SCK das suas peças SPI (um Pmod AD1, DA2): os seus fios respondem num dezasseis avos do seu período; vazio: 3,125 MHz', 'no module': 'sem módulo', 'no firmware': 'sem firmware', 'no board': 'sem placa',
  // (a removed node's folder, #5488: web/js/system-folders-ui.js)
  'Remove Node': 'Remover Nó',
  'Not made: its file is not in the project folder': 'Não gerado: o seu ficheiro não está na pasta do projeto',
  "its run's time: more than 0 and at most 10000 ms (10 s)": 'o tempo da sua corrida: mais de 0 e no máximo 10000 ms (10 s)',   // (a Simulation Properties' refusal, #5652, #6257)
  // (a Zynq board's processing system, #4686: its program in Properties, New Source, the Design pane)
  'PS program': 'Programa do PS', 'New PS Program': 'Novo Programa do PS', 'PS Program (Zynq)': 'Programa do PS (Zynq)', '(Cortex-A9)': '(Cortex-A9)',
  "a .c of its ps/: the Cortex-A9's program, its starter written when the System is saved": 'um .c da sua pasta ps/: o programa do Cortex-A9, o inicial escrito quando o Sistema é guardado',
  'PS–PL register map': 'Mapa de registos PS–PL',
  "an AXI4-Lite register map of its folder: its PL built with the PS7, its M_AXI_GP0 on the map's registers": 'um mapa de registos AXI4-Lite da sua pasta: a sua PL construída com o PS7, o seu M_AXI_GP0 nos registos do mapa',
  "Its processing system's program, ps/main.c: its starter (the UART says hello, an LED blinks), written when the System is saved": 'O programa do seu sistema de processamento, ps/main.c: o inicial (a UART diz olá, um LED pisca), escrito quando o Sistema é guardado',
};
export const SYSTEM_PT_PATTERNS = [
  [/^no node of (\S+) is chosen to run$/, 'nenhum nó de $1 está escolhido para correr'],   // (Simulation and Emulation Properties' refusal, #6257)
  // (a bench's communication cables, #6328: core/circuit-cables.js, web/js/circuit-cables-ui.js)
  [/^(\S+): its cable (\S+): (.+)$/, (m, n, c, why) => `${n}: o seu cabo ${c}: ${t(why)}`],
  [/^(\S+) is on (\S+) already: an interface joins one cable or link$/, '$1 já está em $2: uma interface liga um só cabo ou ligação'],
  [/^a cable joins two boards: (\S+) and (\S+) are both of (\S+)$/, 'um cabo liga duas placas: $1 e $2 são ambos de $3'],
  [/^(\S+) is (\S+), (\S+) is (\S+): a cable joins two interfaces of one kind$/, '$1 é $2, $3 é $4: um cabo liga duas interfaces de um mesmo tipo'],
  [/^(\S+) and (\S+): MQTT is a network's, not a cable's \(a link of the System\)$/, '$1 e $2: o MQTT é de uma rede, não de um cabo (uma ligação do Sistema)'],
  [/^(\S+): its board is not on the bench \(a board part labelled (\S+)\)$/, '$1: a sua placa não está na bancada (uma peça placa com a etiqueta $2)'],
  [/^'([^']*)' is not a cable's end: node\.interface$/, "'$1' não é uma ponta de cabo: nó.interface"],
  [/^the System has a link named (\S+)$/, 'o Sistema tem uma ligação chamada $1'],
  [/^(\S+): a node of the System, its (.+) \((\S+), labelled (\S+)\)$/, (m, id, title, part, lab) => `${id}: um nó do Sistema, ${/^(Terminal|Broker MQTT)$/.test(t(title)) ? 'o seu' : 'a sua'} ${t(title)} (${part}, com a etiqueta ${lab})`],   // (a Terminal, a broker: #6433)
  [/^(\S+) is a cable of the bench (\S*): delete it there$/, '$1 é um cabo da bancada $2: apague-o lá'],
  [/^(\S+) is a board of the bench (\S*): delete it there$/, '$1 é uma placa da bancada $2: apague-a lá'],
  [/^Open the bench (\S+), where the cable is edited$/, 'Abrir a bancada $1, onde o cabo se edita'],
  [/^no node '([^']+)' in the System$/, "nenhum nó '$1' no Sistema"],
  [/^(\S+): no interface '([^']+)'$/, "$1: nenhuma interface '$2'"],
  [/^Cable: from (\S+); now click the other board$/, 'Cabo: de $1; agora clique na outra placa'],
  [/^(\S+) names no node of the System: its label is to be a node's id$/, '$1 não nomeia nenhum nó do Sistema: a sua etiqueta deve ser o id de um nó'],
  [/^(\S+) has no interface to join: add one in its Properties$/, '$1 não tem nenhuma interface para ligar: acrescente uma nas suas Propriedades'],
  // (Program All / Program Node's board picked by hand, #5489: web/js/system-program-ui.js)
  [/^The board to program the node (\w+) on:$/, 'A placa onde programar o nó $1:'],
  [/^Push button to 1 \(([\d.]+) V\)$/, 'Botão de pressão para 1 ($1 V)'],
  [/^(\w+): click to drive it \(Held at 0 or 1, a push button\); right-click for its menu$/, '$1: clique para o ligar (fixo a 0 ou a 1, um botão de pressão); clique direito para o seu menu'],
  [/^(\w+): a link's, a shield's or the USB serial port's$/, '$1: de uma ligação, de um shield ou da porta série USB'],
  [/^Button (S\d) \((R[A-G]\d+)\)$/, 'Botão $1 ($2)'], [/^Button (S\d): its pin is a link's$/, 'Botão $1: o seu pino é de uma ligação'],
  [/^LED (D\d+) \((R[A-G]\d+)\)$/, 'LED $1 ($2)'], [/^(PIC24\w+), its 8 MHz crystal$/, '$1, o seu cristal de 8 MHz'],
  // (Find Boards in the browser edition, #5586: web/js/system-build-ui.js)
  [/^(.+): the local server lists the boards connected to its computer \(the browser edition sees only a board it was given, when it programs it\)$/,
    '$1: o servidor local lista as placas ligadas ao seu computador (a edição para browser só vê uma placa que lhe foi dada, quando a programa)'],
  [/^(.+): a System's boards are programmed by the local server for now \(the browser edition programs an FPGA project's board\)$/,
    '$1: por agora, as placas de um System são programadas pelo servidor local (a edição para browser programa a placa de um projeto FPGA)'],
  [/^the System project '(.+)' has no System document \(\.sys\.json\)$/, "o projeto System '$1' não tem documento System (.sys.json)"],
  // (the System Emulator's panel, web/js/system-emulate-ui.js)
  [/^Emulation Properties: Emulate Bench runs (every node|.+?)(; (.+))?$/, (m, w, x, models) => `Propriedades da Emulação: Emular a Bancada corre ${w === 'every node' ? 'todos os nós' : w}${models ? `; ${models.replace(/(\S+) on its (.+?) model/g, (y, id, mo) => `${id} no seu modelo ${{ 'Behavioral (RTL)': 'Comportamental (RTL)', 'Post-Synthesis': 'Pós-Síntese', 'Post-Translate': 'Pós-Translate', 'Post-Map': 'Pós-Map', 'Post-Place & Route': 'Pós-Place & Route' }[mo] ?? mo}`)}` : ''}`],
  [/^Emulation Properties: ([\s\S]+)$/, 'Propriedades da Emulação: $1'],   // (after the specific one above, #6273)
  // (an FPGA node's constraints, #5601: web/js/system-constraints-ui.js)
  [/^([A-Za-z]\w*): an FPGA node with no module$/, '$1: um nó FPGA sem módulo'],
  [/^([A-Za-z]\w*): no FPGA board '(.*)'$/, "$1: não há a placa FPGA '$2'"],
  [/^no FPGA node '(.+)' in the System$/, "não há o nó FPGA '$1' no System"],
  // (a CPU node's drawing's last badge, #5488: web/js/design.js)
  [/^The node's base language: (.+)$/, 'A linguagem de base do nó: $1'],
  // (a CPU node's drawing's [C], #5486: web/js/design-cpu.js)
  [/^Not made: it has errors: (.+)$/, 'Não gerado: tem erros: $1'], [/^Not updated: (.+)$/, 'Não atualizado: $1'],
  [/^Delete the folder '(.+)' of the removed node ([A-Za-z]\w*) and the (\d+) file\(s\) in it from the project\?(\n\(They are moved to the workspace's \.trash folder, from where you can move them back\.\))?\n\n([\s\S]*)$/,
    (m, dir, id, n, trash, list) => `Apagar a pasta '${dir}' do nó removido ${id} e o(s) ${n} ficheiro(s) que contém do projeto?${trash ? '\n(São movidos para a pasta .trash da área de trabalho, de onde os pode repor.)' : ''}\n\n${list}`],
  [/^(FPGA|Microcontroller|Serial terminal|Circuit) ([A-Za-z]\w*)$/, (m, k, id) => `${{ FPGA: 'FPGA', Microcontroller: 'Microcontrolador', 'Serial terminal': 'Terminal série', Circuit: 'Circuito' }[k]} ${id}`],
  [/^Link ([A-Za-z]\w*)$/, 'Ligação $1'], [/^Waves \((.+)\)$/, 'Ondas ($1)'],
  [/^(Emulate Bench|Simulate Bench|(?:Emulate|Simulate) Node \S+): compiling…$/, (m, w) => `${/ Node /.test(w) ? w.replace(/^(Emulate|Simulate) Node /, (x, v) => `${v === 'Emulate' ? 'Emular' : 'Simular'} o Nó `) : t(w)}: a compilar…`],   // (its console line, #6256)
  [/^Emulate \((.+)\)$/, 'Emular ($1)'], [/^Simulate \((.+)\)$/, 'Simular ($1)'], [/^1\/(\d+) of real time$/, '1/$1 do tempo real'],
  [/^(\S+): (Behavioral \(RTL\)|Post-Synthesis|Post-Translate|Post-Map|Post-Place & Route)$/, (m, n, x) => `${n}: ${{ 'Behavioral (RTL)': 'Comportamental (RTL)', 'Post-Synthesis': 'Pós-Síntese', 'Post-Translate': 'Pós-Translate', 'Post-Map': 'Pós-Map', 'Post-Place & Route': 'Pós-Place & Route' }[x]}`],
  // (the System's run's time, its Simulation Properties', #5581)
  [/^Run (\d+) ms$/, 'Correr $1 ms'], [/^Run the System for (\d+) ms$/, 'Correr o Sistema durante $1 ms'], [/^New: (\S+)$/, 'Novo: $1'],
  [/^Simulation Properties: (\S+) made, the System's stimulus file \(its controls and the text typed, at their times\)\.$/,
    'Propriedades da Simulação: $1 criado, o ficheiro de estímulos do Sistema (os seus controlos e o texto escrito, nos seus tempos).'],
  [/^Simulation Properties: Simulate Bench runs (every node|.+?) for (\d+) ms(, its stimulus (\S+))?$/,
    (m, w, ms, x, f) => `Propriedades da Simulação: Simular a Bancada corre ${w === 'every node' ? 'todos os nós' : w} durante ${ms} ms${f ? `, os seus estímulos ${f}` : ''}`],
  // (an FPGA node's constraints file, #5581)
  [/^I\/O Pin Planning \((\S+)\)$/, 'Planeamento de Pinos de E/S ($1)'],
  [/^(\S+): no constraints file (\S+) yet: its module's ports are on no pin of its board \(its I\/O Pin Planning\)$/,
    '$1: ainda sem ficheiro de restrições $2: as portas do seu módulo não estão em nenhum pino da sua placa (o seu Planeamento de Pinos de E/S)'],
  [/^(\S+): its constraints file (\S+) cannot be read: (.+)$/, '$1: o seu ficheiro de restrições $2 não pode ser lido: $3'],
  [/^(\S+): its pins (written to|set in) its constraints file (\S+)$/, (m, n, how, f) => `${n}: os seus pinos ${how === 'written to' ? 'escritos no' : 'definidos no'} seu ficheiro de restrições ${f}`],
  [/^(\S+): (\S+): its pins (written to|set in) its constraints file (\S+) \(a System's pins are in its FPGA nodes' constraints files now\)\.$/,
    (m, d, n, how, f) => `${d}: ${n}: os seus pinos ${how === 'written to' ? 'escritos no' : 'definidos no'} seu ficheiro de restrições ${f} (os pinos de um Sistema estão agora nos ficheiros de restrições dos seus nós FPGA).`],
  [/^(\S+): its module's ports are on no pin of its board \(its I\/O Pin Planning\)$/, '$1: as portas do seu módulo não estão em nenhum pino da sua placa (o seu Planeamento de Pinos de E/S)'],
  // (the Emulate task's tree, #5581: a node's firmware and circuit, the System's row, a terminal's; what runs)
  [/^(\S+) \(System\)$/, '$1 (Sistema)'],
  [/^(\S+) runs with the nodes it is linked to$/, '$1 corre com os nós a que está ligado'],
  // (a task's tree's rows as the Design pane's, #6537: a bench's, a node with nothing to run in that task)
  [/^Bench \((\S+\.circ\.json)\)$/, 'Bancada ($1)'],
  [/^(\S+) has nothing to (simulate|emulate|implement)$/, (m, id, t) => `${id} não tem nada a ${{ simulate: 'simular', emulate: 'emular', implement: 'implementar' }[t]}`],
  // (the Implement task's tree, #5581's part 4: a firmware given, a node Silinx does not program yet)
  [/^Firmware: (\S+)$/, 'Programa (firmware): $1'], [/^(\S+): its firmware (\S+), made outside Silinx: nothing to build$/, '$1: o seu firmware $2, feito fora do Silinx: nada a construir'],
  [/^(\S+): a PIC24 is not programmed by Silinx yet: load its (\S+) with MPLAB IPE$/, '$1: um PIC24 ainda não é programado pelo Silinx: carregue o seu $2 com o MPLAB IPE'],
  [/^(\S+): a MicroPython node is not programmed by Silinx yet: copy its \.py files with mpremote$/, '$1: um nó MicroPython ainda não é programado pelo Silinx: copie os seus ficheiros .py com o mpremote'],
  // (an FPGA node's model, #5612)
  [/^(Emulate Bench|Emulate Node \S+): (\S+)'s (.+) model is not made yet: its flow makes it first\.$/, '$1: o modelo $3 de $2 ainda não está feito: o seu fluxo fá-lo primeiro.'],
  [/^(Emulate Bench|Emulate Node \S+): (\S+)'s (.+) model could not be made$/, '$1: o modelo $3 de $2 não pôde ser feito'],
  [/^(Emulate Bench|Emulate Node \S+): (\S+)'s flow made no (.+) model$/, '$1: o fluxo de $2 não fez nenhum modelo $3'], [/^(\d+)% of real time$/, '$1% do tempo real'],
  // (a node's Implement in the browser edition: web/js/system-implement-ui.js, #5446)
  [/^(.+): a System's node is implemented by the local server for now \(the browser edition implements an FPGA project\)$/,
    '$1: um nó de um Sistema é implementado pelo servidor local, por agora (a edição do browser implementa um projeto FPGA)'],
  // (a node's firmware compiled in the browser edition: web/js/system-firmware-ui.js, #4695 phase 5)
  [/^(.+): the node has no sketch \(an \.ino\) nor assembly program \(an \.asm\) in its folder (.+)\/: write one, or give the node a \.hex made elsewhere$/,
    '$1: o nó não tem sketch (um .ino) nem programa em assembly (um .asm) na sua pasta $2/: escreva um, ou dê ao nó um .hex feito noutro lado'],
  // (a PIC24 node's in the browser edition, #5482)
  [/^(.+): a PIC24 node's C is compiled by XC16, on the local server or its ISE machine \(the browser edition assembles its \.s or \.asm only\): give the node the \.hex MPLAB X built$/,
    '$1: o C de um nó PIC24 é compilado pelo XC16, no servidor local ou na sua máquina do ISE (a edição do browser só assembla o seu .s ou .asm): dê ao nó o .hex que o MPLAB X construiu'],
  [/^(.+): (\w+): (\d+) assembly files in its folder (.+)\/ \((.+)\): Silinx's assembler builds one, the one named as the node's firmware \(its \.hex\)$/,
    '$1: $2: $3 ficheiros de assembly na sua pasta $4/ ($5): o assembler do Silinx constrói um, o que tem o nome do programa (firmware) do nó (o seu .hex)'],
  [/^PS UART (\S+)$/, 'UART do PS $1'],
  [/^System node (\S+) Status$/, 'Estado do nó $1 do Sistema'], [/^Design Summary \((\S+)\)$/, 'Resumo do Projeto ($1)'],   // (a node's Design Summary, #5632)
  [/^View Memory Report: no report yet for System node (\S+): run its Build first$/, 'Ver Relatório de Memória: ainda não há relatório do nó $1 do Sistema: corra primeiro o seu Construir'],   // (#6542)
  [/^(.+): no report yet for System node (\S+): run its Implement Design first$/, '$1: ainda não há relatório do nó $2 do Sistema: corra primeiro o seu Implementar Projeto'],   // (a Zynq's PS UART's properties, #4687)
  // (a Zynq's PS program in the browser edition, #4687: compiled there since #5904, loaded and started by the local server)
  [/^(.+): a Zynq's PS program is loaded and started by the local server's OpenOCD for now \(the browser edition compiles it, it does not load it\): run Silinx's server$/,
    '$1: o programa do PS de um Zynq é carregado e arrancado pelo OpenOCD do servidor local, por agora (a edição do browser compila-o, não o carrega): use o servidor do Silinx'],
  // (the register map's Header, its map in error: web/js/drawings-regs.js)
  [/^([^:]+): (.+): no header written$/, '$1: $2: cabeçalho não escrito'],
  [/^(\d+) registers? · (\d+) bytes?$/, (m, n, b) => `${n} ${n === '1' ? 'registo' : 'registos'} · ${b} byte${b === '1' ? '' : 's'}`],
  [/^(\d+) wires? · (\d+) links?$/, (m, n, l) => `${n} ${n === '1' ? 'fio' : 'fios'} · ${l} ${l === '1' ? 'ligação' : 'ligações'}`],
  [/^(\d+) nodes? · (\d+) links?$/, (m, n, l) => `${n} ${n === '1' ? 'nó' : 'nós'} · ${l} ${l === '1' ? 'ligação' : 'ligações'}`],
  // (the System's simulation refused, its Simulation Properties' refusals, #5652: after the Simulation Properties' own lines)
  [/^cannot simulate (\S+): ([\s\S]*)$/, (m, p, e) => `não foi possível simular ${p}: ${t(e)}`],
  [/^cannot check (\S+): ([\s\S]*)$/, (m, p, e) => `não foi possível verificar ${p}: ${t(e)}`],   // (Check Bench, #6633)
  [/^(\S+): a stimulus file is a \.stim\.json$/, '$1: um ficheiro de estímulos é um .stim.json'], [/^(\S+): no such file in the project$/, '$1: não existe esse ficheiro no projeto'],
  [/^Simulation Properties: ([\s\S]+)$/, (m, e) => `Propriedades da Simulação: ${t(e)}`],
  // (Program All / Program Node refused, web/js/system-program-ui.js)
  [/^(Program All|Program Node): the System is not open$/, (m, n) => `${t(n)}: o Sistema não está aberto`],
  [/^(Program All|Program Node): no node '([^']+)' to program in the System$/, (m, n, id) => `${t(n)}: nenhum nó '${id}' para programar no Sistema`],
  [/^(\S+): (\S+): the PS's starter program written$/, '$1: $2: o programa inicial do PS escrito'],
  [/^a PS program is a Zynq board's \(the Zybo Z7, the Arty Z7\): this project's board is (\S+)$/, 'um programa do PS é de uma placa Zynq (a Zybo Z7, a Arty Z7): a placa deste projeto é $1'],
  [/^a PS program is a Zynq board's \(the Zybo Z7, the Arty Z7\): this project's board is none \(a System's FPGA node: its PS program in its Properties\)$/, 'um programa do PS é de uma placa Zynq (a Zybo Z7, a Arty Z7): este projeto não tem placa (num nó FPGA de um Sistema: o seu programa do PS nas suas Propriedades)'],
  // (a processor board's bench, #5898, #6322, #6466: core/processor-shield.js)
  [/^(.+): a bench for its (.+), (\S+): place parts and shields on it and wire them to the board's pins; Emulate Node runs the board with it\.$/,
    "$1: uma bancada para a sua $2, $3: coloque peças e shields nela e ligue-os aos pinos da placa; o Emular o Nó corre a placa com ela."],
  [/^(.+): a bench is a processor board's Board project's \(an Arduino, a Raspberry Pi Pico or an ESP32 alone\)$/, "$1: uma bancada é de um projeto Placa de uma placa de processador (um Arduino, um Raspberry Pi Pico ou um ESP32 sozinho)"],
  [/^(.+): the (.+) has its own buttons and display, and no bench$/, '$1: a $2 tem os seus próprios botões e mostrador, e nenhuma bancada'],
  [/^(.+) has a bench already: (\S+)$/, '$1 já tem uma bancada: $2'],
  [/^(.+): its System has no node of its board$/, '$1: o seu Sistema não tem nenhum nó da sua placa'],
  // (a stimulus's assertions, #6555: core/system-expect.js)
  [/^stimulus: expect\[(\d+)\]: (\S+) is (\S+) at (.+), as expected$/, 'estímulo: expect[$1]: $2 está a $3 aos $4, como esperado'],
  [/^stimulus: expect\[(\d+)\]: (\S+) is (\S+) at (.+), not (\S+)$/, 'estímulo: expect[$1]: $2 está a $3 aos $4, não a $5'],
  [/^stimulus: expect\[(\d+)\]: terminal (\S+) has received (".*") by (.+), as expected$/, 'estímulo: expect[$1]: o terminal $2 recebeu $3 até aos $4, como esperado'],
  [/^stimulus: expect\[(\d+)\]: terminal (\S+) has not received (".*") by (.+) \(it has (".*")\)$/, 'estímulo: expect[$1]: o terminal $2 não recebeu $3 até aos $4 (tem $5)'],
  [/^Registers of (\S+) at (.+)$/, 'Registos de $1 aos $2'],   // (a processor's registers when its run stops, #6558)
  // (a System run's own lines, its views' console, #6274: the run's name, then its line; the general one last, its line
  // translated by the patterns above, an engine's text as it is)
  [/^(Emulate Bench|Simulate Bench|Emulate Node \S+|Simulate Node \S+): paused at (.+)\.$/, (m, n, at) => `${runName(n)}: em pausa a ${at}.`],
  [/^(Emulate Bench|Simulate Bench|Emulate Node \S+|Simulate Node \S+): (.+) ready, (\d+) (wire|board)\(s\)\.$/,
    (m, n, ids, k, w) => `${runName(n)}: ${ids} pronto(s), ${k} ${w === 'wire' ? 'fio(s)' : 'placa(s)'}.`],
  [/^(Emulate Bench|Simulate Bench|Emulate Node \S+|Simulate Node \S+): ([\s\S]+)$/, (m, n, line) => `${runName(n)}: ${t(line)}`],
];
