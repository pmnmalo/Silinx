// Portuguese strings of a multi-device project's bench, its check and its runs (web/js/bench-open.js, the Properties of its parts,
// design-bench.js, #4700; merged into the dictionary of i18n.js). The core's edit and check messages are said in the
// console as the MCP server says them.
import { t } from './i18n.js';   // (an error's own text, read only inside its pattern's function: no cycle at load time)

/** A migration's reasons, one or several joined by '; ' (core/bench-migrate.js, #9590), each translated by its own pattern. */
export const reasons = e => { const all = e.split('; '), pt = all.map(x => t(x)); return pt.some((x, i) => x !== all[i]) ? pt.join('; ') : t(e); };
// (a run's name: Simulate Bench's, Simulate Device's, Try it's, the bench's or its devices', #8051: Emulate Bench's and Emulate
// Node's gone)
const runName = n => { const m = /^Simulate Device (\S+)$/.exec(n), y = /^Try it: (.+)$/.exec(n); return m ? `${t('Simulate Device')} ${m[1]}` : y ? `Experimentar: ${y[1] === 'bench' ? 'bancada' : y[1]}` : t(n); };
// (a netlist model's name in a run's line, in small letters there, #8118: 'post-synthesis', Pós-Síntese)
const modelPt = mo => t(mo.replace(/(^|[-\s])([a-z])/g, (m, a, c) => a + c.toUpperCase()));

/** "the Zybo Z7, the Arty Z7" (core/zynq-ps.js zynqBoardsSaid) in Portuguese (#4692). */
export const theBoards = (s) => s.replace(/\bthe (?=\S)/g, 'a ');

export const SYSTEM_PT = {
  // toolbar
  'Arduino Uno': 'Arduino Uno', 'Arduino Nano': 'Arduino Nano', 'Arduino Mega 2560': 'Arduino Mega 2560', 'Arduino Leonardo': 'Arduino Leonardo', 'Arduino Pro Mini': 'Arduino Pro Mini', 'Arduino Pro Mini 3.3 V': 'Arduino Pro Mini 3,3 V', 'SparkFun Pro Micro': 'SparkFun Pro Micro', 'SparkFun Pro Micro 3.3 V': 'SparkFun Pro Micro 3,3 V', 'Terminal': 'Terminal', 'Link': 'Ligação',
  'ESP32': 'ESP32',   // (#5495)
  'Pico': 'Pico',   // (#5494)
  'MQTT broker': 'broker MQTT', "Click the canvas to add an MQTT broker: the Pico Ws' messages, published and subscribed": 'Clique na tela para acrescentar um broker MQTT: as mensagens dos Pico W, publicadas e subscritas',   // (#5500)
  "Its link to an MQTT broker: its program's network and umqtt.simple": 'A sua ligação a um broker MQTT: o network e o umqtt.simple do seu programa',
  '+ MQTT': '+ MQTT', 'Add its MQTT interface: its link to a broker': 'Acrescentar a sua interface MQTT: a sua ligação a um broker',
  'MicroPython': 'MicroPython', 'CircuitPython': 'CircuitPython',   // (#5697)
  'Explorer 16/32': 'Explorer 16/32', 'Click the canvas to add an Explorer 16/32: a PIC24FJ1024GB610, its firmware a .hex': 'Clique na tela para acrescentar uma Explorer 16/32: um PIC24FJ1024GB610, o seu programa um .hex',
  // side panel
  'System': 'Sistema', 'Check Bench': 'Verificar a Bancada', 'View/Edit Bench': 'Ver/Editar Bancada',   // (the Processes pane, #5414)
  'View/Edit Drawing': 'Ver/Editar Desenho',   // (a System's FPGA module's, #5443)
  'Implement Bench': 'Implementar a Bancada', 'Synthesize': 'Sintetizar',   // (every FPGA node on its own board; a node's, #5446)
  'Build Plan': 'Plano de Construção', 'Build All': 'Construir Tudo',   // (the System's build plan and its nodes built, #5489)
  'Every device (Program All)': 'Todos os dispositivos (Programar Tudo)',   // (Program's choice of a device, #7925: web/js/program-choose.js)
  'Program All': 'Programar Tudo', 'Program Device': 'Programar Dispositivo', 'Choose the Board': 'Escolher a Placa', 'Skip': 'Saltar',   // (its nodes on their boards, #5489)
  // (an STM32 board programmed from the browser, #6647: web/js/bench-program-ui.js, web/js/bench-stm32-program.js)
  'Program the FPGA': 'Programar a FPGA', 'Program the STM32 Board': 'Programar a Placa STM32', 'Program the MSP430 LaunchPad': 'Programar a LaunchPad MSP430', 'Program the PIC24 Board': 'Programar a Placa PIC24', 'Download .hex': 'Descarregar .hex', 'From This Browser…': 'A Partir Deste Navegador…', 'ST-Link (WebUSB)…': 'ST-Link (WebUSB)…',
  'its serial bootloader (Web Serial)…': 'o seu bootloader série (Web Serial)…',
  'Its serial bootloader: a USB-serial adapter on PA9 and PA10, its NRST button pressed while its BOOT0 button is held.': 'O seu bootloader série: um adaptador USB-série em PA9 e PA10, o seu botão NRST premido com o seu botão BOOT0 mantido premido.',
  'Its serial bootloader: a USB-serial adapter on PA9 and PA10, its BOOT0 jumper at 1 and its reset pressed.': 'O seu bootloader série: um adaptador USB-série em PA9 e PA10, o seu jumper BOOT0 a 1 e o seu reset premido.',
  'No connected board was found by the local server.': 'O servidor local não encontrou nenhuma placa ligada.',   // (an Arduino over Web Serial, #5448)
  'Connected Boards': 'Placas Ligadas', 'USB id': 'Identificador USB', 'USB serial': 'Número de série USB',   // (its nodes' boards by their USB id, #5489)
  "vendor:product, hexadecimal (empty: the board's)": 'fabricante:produto, em hexadecimal (vazio: o da placa)',
  'its board told apart from another of the same kind': 'distingue a sua placa de outra do mesmo tipo',
  "its ARM PLL divided by 1 to 63, at most 667 MHz; empty: its board's": 'o seu PLL ARM dividido por 1 a 63, no máximo 667 MHz; vazio: o da placa',
  'PS program simulated as': 'Programa do PS simulado como', 'Interpreted C': 'C interpretado', 'Compiled ARM code': 'Código ARM compilado',   // (#4690)
  "PS program's memory": 'Memória do programa do PS', 'On-chip memory (192 KB)': 'Memória interna do chip (192 KB)',   // (#4692; DDR its own name)
  'CPU clock (MHz)': 'Relógio do CPU (MHz)', "FCLK0, the PL's clock (MHz)": 'FCLK0, o relógio da PL (MHz)',   // (a Zynq board's PS clocks, #5896, #6675)
  "the PL's clock from the PS: its IO PLL divided by two divisors; empty: its board's": 'o relógio da PL vindo do PS: o seu PLL de E/S dividido por dois divisores; vazio: o da placa',
  'EMIO line': 'Linha EMIO', '+ EMIO Line': '+ Linha EMIO', 'Remove the EMIO line': 'Remover a linha EMIO',   // (a Zynq's PS's GPIO lines, #9245)
  "the line of the PS's GPIO, 0 to 31 its bank 2, 32 to 63 its bank 3": 'a linha do GPIO do PS, 0 a 31 o seu banco 2, 32 a 63 o seu banco 3',
  'the pin of its board the line is on': 'o pino da sua placa em que a linha está',
  "Put a line of the PS's GPIO on a pin of its board, through the PL": 'Pôr uma linha do GPIO do PS num pino da sua placa, através da PL',
  '+ PS UART': '+ UART do PS', 'PS UART': 'UART do PS',
  "Add its processing system's UART: the board's USB serial port, for a serial terminal": 'Acrescentar a UART do seu sistema de processamento: a porta série USB da placa, para um terminal série',
  'AXI4-Lite (Zynq PS)': 'AXI4-Lite (PS do Zynq)', 'Base address': 'Endereço base',   // (a register map on AXI4-Lite, #4688)
  'Interrupt': 'Interrupção', 'Its port': 'O seu porto',   // (an AXI4-Lite map's, #4692)
  "An interrupt of the PL's module to the PS: a high level on IRQ_F2P[0]": 'Uma interrupção do módulo da PL ao PS: um nível alto em IRQ_F2P[0]',
  "The module's output that asks for the interrupt (1 bit, high until the program answers it)": 'A saída do módulo que pede a interrupção (1 bit, alta até o programa a atender)',
  "The base address of its 4 KB window on the PS's M_AXI_GP0 (0x40000000 to 0x7FFFF000)": 'O endereço base da sua janela de 4 KB no M_AXI_GP0 do PS (0x40000000 a 0x7FFFF000)',
  "Write the program's header of the map (its addresses, a read and a write for each register): a microcontroller's in its folder, a module (.py) where it runs Python; a Zynq PS's in its ps/": 'Escrever o cabeçalho do programa do mapa (os seus endereços, uma leitura e uma escrita por registo): o de um microcontrolador na sua pasta, um módulo (.py) onde corre Python; o do PS de um Zynq na sua ps/',
  'View Synthesis Report': 'Ver o Relatório de Síntese', 'View Static Timing Report': 'Ver o Relatório de Temporização Estática', 'Bench File:': 'Ficheiro da Bancada:',   // (a node's reports, #5632)
  'Compile PS Program': 'Compilar o Programa do PS', 'Run PS Program': 'Correr o Programa do PS', 'Download BOOT.bin': 'Transferir o BOOT.bin', 'Write PYNQ Overlay': 'Escrever o Overlay PYNQ',   // (a Zynq's, #4687)
  'Build': 'Construir', 'View Memory Report': 'Ver Relatório de Memória', 'A process is already running (use Stop to cancel it)': 'Já está um processo em curso (use Parar para o cancelar)',   // (a processor node's Implement: its program to its .hex, #5503, #6542)
  'Id': 'Identificador', 'Module': 'Módulo', 'Board': 'Placa', 'Variant': 'Variante', "(the board's)": '(a da placa)',
  'a .hex or an .elf of the project': 'um .hex ou um .elf do projeto', "a .hex of the project (XC16's)": 'um .hex do projeto (do XC16)', "a .hex of the project (its Build's or XC8's)": 'um .hex do projeto (o do seu Construir ou do XC8)', "a .hex of the project (its Build's or XC32's)": 'um .hex do projeto (o do seu Construir ou do XC32)', '(none)': '(nenhum)',
  '+ UART': '+ UART', '+ GPIO': '+ GPIO',
  'Add a UART interface: its TX and RX ports': 'Acrescentar uma interface UART: os portos TX e RX',
  'Add GPIO wires: their ports and direction': 'Acrescentar fios GPIO: os portos e a direção',
  "Add GPIO wires: the board's pins and their direction": 'Acrescentar fios GPIO: os pinos da placa e a direção',
  'TX (a pin of the board, or an output of the module)': 'TX (um pino da placa, ou uma saída do módulo)', 'RX (a pin of the board, or an input of the module)': 'RX (um pino da placa, ou uma entrada do módulo)',
  // an SPI bus (#5214)
  '+ SPI': '+ SPI', 'Add an SPI bus, the peripheral: its SCK, MOSI, MISO and SS ports': 'Acrescentar um barramento SPI, o periférico: os seus portos SCK, MOSI, MISO e SS',
  'SCK (a pin of the board, or an input of the module)': 'SCK (um pino da placa, ou uma entrada do módulo)', 'MOSI (a pin of the board, or an input)': 'MOSI (um pino da placa, ou uma entrada)', 'MISO (a pin of the board, or an output)': 'MISO (um pino da placa, ou uma saída)', 'SS (a pin of the board, or an input)': 'SS (um pino da placa, ou uma entrada)',
  'SCK rate (Hz)': 'Ritmo do SCK (Hz)', 'Mode': 'Modo',
  // an I²C bus (#5214)
  '+ I²C': '+ I²C', 'Add an I²C bus, the peripheral: its SCL port and its SDA, an inout port': 'Acrescentar um barramento I²C, o periférico: o seu porto SCL e o seu SDA, um porto inout',
  'SCL (a pin of the board, or an input of the module)': 'SCL (um pino da placa, ou uma entrada do módulo)', 'SDA (a pin of the board, or an inout port)': 'SDA (um pino da placa, ou um porto inout)',
  'SCL rate (Hz)': 'Ritmo do SCL (Hz)',
  'Baud': 'Débito (baud)', 'Frame': 'Trama', 'data bits, parity, stop bits: 8N1, 7E1…': 'bits de dados, paridade, bits de paragem: 8N1, 7E1…',
  'Pins': 'Pinos', "the module's ports, a bus's bit as led<0>": 'os portos do módulo, um bit de um barramento como led<0>',
  'Direction': 'Direção', 'in': 'in', 'out': 'out', 'Remove Interface': 'Remover Interface', 'Remove the interface and its link': 'Remover a interface e a sua ligação',
  // the simulation view (#4701)
  '▶ Run': '▶ Correr', '⏸ Pause': '⏸ Pausa', 'Run 100 ms': 'Correr 100 ms', 'Restart': 'Reiniciar', 'Waves': 'Ondas',
  'Run the bench until Pause': 'Correr a bancada até Pausa', 'Run the bench for 100 ms': 'Correr a bancada durante 100 ms',
  'Restart the bench from time 0 (its modules compiled again)': 'Reiniciar a bancada no tempo 0 (os módulos compilados de novo)',
  "Show the bench's waves in the waveform viewer": 'Mostrar as ondas da bancada no visualizador de formas de onda',
  'Type a line, Enter sends it': 'Escreva uma linha, Enter envia-a',
  'change(s)': 'alteração(ões)',
  // (a cable's wiring in the circuit editor's Properties, #6657)
  'Wiring': 'Fios',
  'No wires: no link joins two resolved interfaces': 'Sem fios: nenhuma ligação junta duas interfaces resolvidas',
  // the System Emulator (#5212)
  'Emulate': 'Emular',
  // (an FPGA node's constraints file, #5581: web/js/bench-constraints-ui.js)
  'Its module\'s ports on its board\'s pins, written to its constraints file': 'Os portos do seu módulo nos pinos da sua placa, escritos no seu ficheiro de restrições',
  'Each FPGA\'s model:': 'O modelo de cada FPGA:', 'The model it runs on:': 'O modelo em que corre:',   // (a bench's; a lone FPGA's, #8118)
  // (the System Emulator's toolbar, #5613: web/js/bench-emu-view.js)
  'Run the bench at its rate until Pause': 'Correr a bancada ao seu ritmo até Pausa', 'Rate:': 'Ritmo:',
  'Advance one clock cycle of its FPGA board (a bench of several boards: one step of its scheduler, 100 µs)': 'Avançar um ciclo de relógio da sua placa FPGA (numa bancada de várias placas: um passo do seu escalonador, 100 µs)',
  'Power-cycle the boards: restart the bench from time 0 (its modules compiled again)': 'Desligar e ligar as placas: recomeçar a bancada do tempo 0 (os seus módulos compilados de novo)',
  'The emulation\'s rate against real time': 'O ritmo da emulação face ao tempo real',
  // (the Simulate task's tree of a System, #5581: web/js/bench-simulate-ui.js)
  'Simulate the bench: Simulate Bench runs its devices together, a device\'s Simulate Device that device alone; the run opens here.': 'Simular a Bancada: Simular a Bancada corre os seus dispositivos juntos, Simular Dispositivo corre um só; a execução abre aqui.',
  'Simulate Bench': 'Simular a Bancada', 'Simulate Device': 'Simular Dispositivo', 'Simulation Properties…': 'Propriedades da Simulação…',
  'Simulation Properties': 'Propriedades da Simulação', 'The devices Simulate Bench runs:': 'Os dispositivos que Simular a Bancada corre:',
  'Run time (ms):': 'Tempo de execução (ms):', 'Stimulus file:': 'Ficheiro de estímulos:',
  // (an FPGA's row's Check Syntax's tip, #11304: web/js/device-menu.js)
  'The device\'s top module and its whole hierarchy': 'O módulo de topo do dispositivo e toda a sua hierarquia', 'The device has no top module': 'O dispositivo não tem módulo de topo',
  // (a System's bench rows, #5581, its Try it Properties, #8051: web/js/bench-emulate-ui.js)
  'Open Bench': 'Abrir a Bancada', 'Add Bench': 'Criar Bancada', 'Try it Properties…': 'Propriedades do Experimentar…', 'Try it Properties': 'Propriedades do Experimentar',
  'The devices Try it runs:': 'Os dispositivos que o Experimentar corre:',
  'the project has no bench of devices': 'o projeto não tem uma bancada de dispositivos',
  'Terminals': 'Terminais',
  // (a terminal joined to a real board over Web Serial, #5449: web/js/bench-serial-ui.js)
  // (a device of the bench simulated or real, #9248: web/js/circuit-node-props.js)
  'In Simulate Bench': 'Em Simular a Bancada', 'Simulated': 'Simulado', 'Real board': 'Placa real', 'In QEMU': 'No QEMU', 'Flash image': 'Imagem da flash',
  'In Simulate Bench: simulated, its real board on a USB serial port, or its real firmware in Espressif\'s QEMU, by its UART cable': 'Em Simular a Bancada: simulado, a sua placa real numa porta série USB, ou o seu firmware real no QEMU da Espressif, pelo seu cabo UART',
  'The firmware it runs in QEMU: a file of the project, one flash image of 2, 4, 8 or 16 MB (esptool.py merge_bin)': 'O firmware que corre no QEMU: um ficheiro do projeto, uma imagem da flash de 2, 4, 8 ou 16 MB (esptool.py merge_bin)',
  'In Simulate Bench: simulated, or its real board on a USB serial port, by its UART cable': 'Em Simular a Bancada: simulado, ou a sua placa real numa porta série USB, pelo seu cabo UART',
  'Real Board…': 'Placa Real…', 'Disconnect': 'Desligar', 'Give the terminal back to the emulation': 'Devolver o terminal à emulação',
  "Join this terminal to a real board's USB serial port (Web Serial), at its link's baud and frame": 'Ligar este terminal à porta série USB de uma placa real (Web Serial), com o baud e a trama da sua ligação',
  'LED L (D13)': 'LED L (pino D13)', 'LED matrix, 12 x 8': 'Matriz de LEDs, 12 x 8', 'RX LED (D17)': 'LED RX (pino D17)', 'Power': 'Alimentação',
  // a Raspberry Pi Pico's (#5909)
  'LED (GP25)': 'LED (pino GP25)', 'LED (GPIO21, on at 0)': 'LED (GPIO21, aceso a 0)', 'LED (GPIO2, on at 0)': 'LED (GPIO2, aceso a 0)', 'RP2040, MicroPython (its firmware on rp2040js)': 'RP2040, MicroPython (o seu firmware no rp2040js)',
  // a Raspberry Pi Pico 2's (#6644)
  'RP2350, MicroPython (its firmware on silinx-cortexm)': 'RP2350, MicroPython (o seu firmware no silinx-cortexm)',
  // a BBC micro:bit's (#6646)
  'micro:bit': 'micro:bit', 'Button A (P5)': 'Botão A (P5)', 'Button B (P11)': 'Botão B (P11)',
  'Accelerometer x, mg': 'Acelerómetro x, mg', 'Accelerometer y, mg': 'Acelerómetro y, mg', 'Accelerometer z, mg': 'Acelerómetro z, mg', 'Gesture:': 'Gesto:',
  'Compass x, nT': 'Bússola x, nT', 'Compass y, nT': 'Bússola y, nT', 'Compass z, nT': 'Bússola z, nT', 'Heading:': 'Rumo:',
  'Shake': 'Abanar', 'Shake (held while pressed)': 'Abanar (enquanto premido)', 'Light level': 'Nível de luz', 'Temperature, °C': 'Temperatura, °C',
  'Touch logo (held while pressed)': 'Logótipo tátil (tocado enquanto premido)',
  'Sound level': 'Nível de som', 'Speaker:': 'Altifalante:', 'Radio:': 'Rádio:', 'no tone': 'sem som',
  // a PICDEM 2 Plus (#5506)
  'LCD 16x2 (D4-D7 RD0-RD3, RS RA3, R/W RA2, E RA1)': 'LCD 16x2 (D4-D7 RD0-RD3, RS RA3, R/W RA2, E RA1)',
  'Potentiometer R16 (RA0): 0 to 5 V': 'Potenciómetro R16 (RA0): 0 a 5 V', 'Buzzer P1 (RC2)': 'Buzzer P1 (RC2)',
  'Button S1 (MCLR, the reset)': 'Botão S1 (MCLR, o reset)', 'Temperature sensor TC74 (I²C address 0x4D), °C': 'Sensor de temperatura TC74 (endereço I²C 0x4D), °C',
  // a PICDEM 4 (#10068)
  'LCD 16x2: not simulated yet (a second PIC, U3, drives it)': 'LCD 16x2: ainda não simulado (um segundo PIC, U3, comanda-o)',
  'Button S2 (MCLR, the reset)': 'Botão S2 (MCLR, o reset)',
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
  // its Try it (#8654: web/js/regmap-try.js)
  'Try the register map out: its bus transactions stepped, its registers and the module\'s outputs shown': 'Experimentar o mapa de registos: as transações no barramento passo a passo, os registos e as saídas do módulo à vista',
  'Registers:': 'Registos:', 'Transaction:': 'Transação:', 'Write': 'Escrever', 'Read': 'Ler', 'What the program does on the bus': 'O que o programa faz no barramento',
  'The register it writes or reads': 'O registo que escreve ou lê', 'The value written (0x…, 0b… or decimal)': 'O valor escrito (0x…, 0b… ou decimal)',
  'Do the transaction on the bus: its bytes and the accesses they make said in the console': 'Fazer a transação no barramento: os bytes e os acessos que fazem ditos na consola',
  'Every register back to its reset value, every input to 0': 'Todos os registos de volta ao valor inicial, todas as entradas a 0',
  'Its input, the module\'s logic\'s value: what a read gives': 'A entrada, o valor da lógica do módulo: o que uma leitura dá',
  // the drawing
  'no interface': 'sem interface', 'Serial terminal': 'Terminal série', 'no circuit': 'sem circuito',
  // (a circuit node, #5215)
  'Circuit': 'Circuito',
  'Delete the cable': 'Apagar o cabo',
  'SPI clock (Hz)': 'Relógio SPI (Hz)', 'its SPI parts\' SCK (a Pmod AD1, DA2): its wires answer in a sixteenth of its period; empty: 3.125 MHz': 'o SCK das suas peças SPI (um Pmod AD1, DA2): os seus fios respondem num dezasseis avos do seu período; vazio: 3,125 MHz', 'no module': 'sem módulo', 'no firmware': 'sem firmware', 'no board': 'sem placa',
  'Not made: its file is not in the project folder: a click makes it': 'Não gerado: o seu ficheiro não está na pasta do projeto: um clique gera-o',   // (#7708)
  "its run's time: more than 0 and at most 10000 ms (10 s)": 'o tempo da sua corrida: mais de 0 e no máximo 10000 ms (10 s)',   // (a Simulation Properties' refusal, #5652, #6257)
  // (a Zynq board's processing system, #4686: its program in Properties, New Source, the Design pane)
  'PS program': 'Programa do PS', 'PS Program (Zynq)': 'Programa do PS (Zynq)', '(Cortex-A9)': '(Cortex-A9)',
  'PS–PL register map': 'Mapa de registos PS–PL',
  "an AXI4-Lite register map of its folder: its PL built with the PS7, its M_AXI_GP0 on the map's registers": 'um mapa de registos AXI4-Lite da sua pasta: a sua PL construída com o PS7, o seu M_AXI_GP0 nos registos do mapa',
};
export const SYSTEM_PT_PATTERNS = [
  [/^Add the board's SPI bus \((\w+)\), the master: SCK (\w+), MOSI (\w+), MISO (\w+), SS (\w+)$/, 'Acrescentar o barramento SPI da placa ($1), o mestre: SCK $2, MOSI $3, MISO $4, SS $5'],   // (an STM32's, #9039)
  [/^Add the board's I²C bus \((\w+)\), the master: SCL (\w+), SDA (\w+)$/, 'Acrescentar o barramento I²C da placa ($1), o mestre: SCL $2, SDA $3'],   // (an STM32's, #9039)
  [/^Add one of the board's SPI buses, the master: (\w+) \(SCK (\w+), MOSI (\w+), MISO (\w+), SS (\w+)\) or (\w+) \((\w+, \w+, \w+, \w+)\)$/, 'Acrescentar um dos barramentos SPI da placa, o mestre: $1 (SCK $2, MOSI $3, MISO $4, SS $5) ou $6 ($7)'],   // (a board of two, #10565)
  [/^Add one of the board's SPI buses, the master: (\w+) \(SCK (\w+), MOSI (\w+), MISO (\w+), SS (\w+)\) or (\w+) \((\w+, \w+, \w+, \w+)\), where the program maps an SPI module$/, 'Acrescentar um dos barramentos SPI da placa, o mestre: $1 (SCK $2, MOSI $3, MISO $4, SS $5) ou $6 ($7), onde o programa liga um módulo SPI'],
  [/^Add one of the board's I²C buses, the master: (\w+) \(SCL (\w+), SDA (\w+)\) or (\w+) \((\w+, \w+)\)$/, 'Acrescentar um dos barramentos I²C da placa, o mestre: $1 (SCL $2, SDA $3) ou $4 ($5)'],
  // a micro:bit's radio (#6646)
  // (an FPGA's modules, #7197: core/bench-edit.js changeNode)
  [/^(\S+): modules: (.+): not a module's name$/, '$1: módulos: $2: não é nome de um módulo'],
  [/^channel (\d+), group (\d+): (\d+) sent, (\d+) received$/, 'canal $1, grupo $2: $3 enviados, $4 recebidos'],
  [/^no device of (\S+) is chosen to run$/, 'nenhum dispositivo de $1 está escolhido para correr'],   // (Simulation and Emulation Properties' refusal, #6257)
  // (a bench's communication cables, #6328: core/circuit-cables.js, web/js/circuit-cables-ui.js)
  [/^Cable (\S+): (no device '.+' on the bench)$/, (m, c, why) => `Cabo ${c}: ${t(why)}`],   // (#11685)
  [/^(\S+): its cable (\S+): (.+)$/, (m, n, c, why) => `${n}: o seu cabo ${c}: ${t(why)}`],
  [/^(\S+) is on (\S+) already: an interface joins one cable or link$/, '$1 já está em $2: uma interface liga um só cabo ou ligação'],
  [/^a cable joins two boards: (\S+) and (\S+) are both of (\S+)$/, 'um cabo liga duas placas: $1 e $2 são ambos de $3'],
  [/^(\S+) is (\S+), (\S+) is (\S+): a cable joins two interfaces of one kind$/, '$1 é $2, $3 é $4: um cabo liga duas interfaces de um mesmo tipo'],
  [/^(\S+) and (\S+): an MQTT link joins a board's MQTT interface to an MQTT broker's$/, '$1 e $2: uma ligação MQTT liga a interface MQTT de uma placa à de um broker MQTT'],
  [/^(\S+): its board is not on the bench \(a board part labelled (\S+)\)$/, '$1: a sua placa não está na bancada (uma peça placa com a etiqueta $2)'],
  [/^'([^']*)' is not a cable's end: device\.interface$/, "'$1' não é uma ponta de cabo: dispositivo.interface"],
  [/^the bench has a cable named (\S+)$/, 'a bancada tem um cabo chamado $1'],
  [/^(\S+): on the bench, its (.+) \((\S+), labelled (\S+)\)$/, (m, id, title, part, lab) => `${id}: na bancada, ${/^(Terminal|Broker MQTT)$/.test(t(title)) ? 'o seu' : 'a sua'} ${t(title)} (${part}, com a etiqueta ${lab})`],   // (a Terminal, a broker: #6433)
  [/^(\S+) is a cable of the bench (\S*): delete it there$/, '$1 é um cabo da bancada $2: apague-o lá'],
  [/^(\S+) is a board of the bench (\S*): delete it there$/, '$1 é uma placa da bancada $2: apague-a lá'],
  [/^Open the bench (\S+), where the cable is edited$/, 'Abrir a bancada $1, onde o cabo se edita'],
  [/^(\S+): no interface '([^']+)'$/, "$1: nenhuma interface '$2'"],
  [/^Cable: from (\S+); now click the other board$/, 'Cabo: de $1; agora clique na outra placa'],
  [/^(\S+) is no board of the bench: a cable joins two boards' interfaces$/, '$1 não é uma placa da bancada: um cabo liga as interfaces de duas placas'],
  // (the Cable tool on a board with no interface, #7790: one of those its board takes added, core/bench-node.js)
  [/^(\S+): a (UART|GPIO) interface added to (\S+), for the cable$/, '$1: uma interface $2 acrescentada a $3, para o cabo'],
  [/^(\S+): an (SPI|I²C|MQTT) interface added to (\S+), for the cable$/, '$1: uma interface $2 acrescentada a $3, para o cabo'],
  [/^(\S+): its PS UART added to (\S+), for the cable$/, '$1: a sua UART do PS acrescentada a $2, para o cabo'],
  [/^(\S+) has no interface to join, and its board takes no interface a cable could join$/, '$1 não tem nenhuma interface para ligar, e a sua placa não aceita nenhuma interface que um cabo possa ligar'],
  [/^(\S+) has no interface to join, and its board takes no (UART|GPIO|SPI|I²C|MQTT|PS UART) interface a cable could join$/, '$1 não tem nenhuma interface para ligar, e a sua placa não aceita nenhuma interface $2 que um cabo possa ligar'],
  [/^(\S+) has no interface to join: add one of the kinds its board takes( for this cable)? \(([^)]*)\)(?:, not '([^']*)')?$/, (_, n, c, k, x) => `${n} não tem nenhuma interface para ligar: acrescente uma, de um dos tipos que a sua placa aceita${c ? ' para este cabo' : ''} (${k})${x ? `, não '${x}'` : ''}`],
  // (Program All / Program Device's board picked by hand, #5489: web/js/bench-program-ui.js)
  [/^The board to program (\w+) on:$/, 'A placa onde programar $1:'],
  [/^(\w+): its board \(serial (.+)\) is not connected; another of its kind is:$/, '$1: a sua placa (número de série $2) não está ligada; outra do seu tipo está:'],
  [/^the (.+) gives no Identify sign yet: tell its boards apart by their serial numbers or ports$/, 'a $1 ainda não dá nenhum sinal de Identificar: distinga as suas placas pelos números de série ou portas'],
  [/^How to program (\w+) from this browser:$/, 'Como programar $1 a partir deste navegador:'],
  // (an FPGA device of the bench programmed from the browser, #7984: web/js/bench-fpga-program.js)
  [/^(\w+): program its (\S+) on the (.+) over its USB\?$/, '$1: programar o seu $2 na $3 através da sua USB?'],
  [/^(\w+): the local server does not see its board: program it from this browser\?$/, '$1: o servidor local não vê a sua placa: programá-la a partir deste navegador?'],
  [/^(\w+): the local server has no OpenOCD \((.+)\): program it from this browser\?$/, (m, id, r) => `${id}: o servidor local não tem o OpenOCD (${t(r)}): programá-la a partir deste navegador?`],
  [/^Push button to 1 \(([\d.]+) V\)$/, 'Botão de pressão para 1 ($1 V)'],
  [/^(\w+): click to drive it \(Held at 0 or 1, a push button\); right-click for its menu$/, '$1: clique para o ligar (fixo a 0 ou a 1, um botão de pressão); clique direito para o seu menu'],
  [/^(\w+): a link's, a shield's or the USB serial port's$/, '$1: de uma ligação, de um shield ou da porta série USB'],
  [/^(Button|Potentiometer|LED) (\w+): on no pin of the (\S+)$/, (m, k, p, c) => `${{ Button: 'Botão', Potentiometer: 'Potenciómetro', LED: 'LED' }[k]} ${p}: em nenhum pino do ${c}`],
  [/^Button (S\d) \((R[A-G]\d+)\)$/, 'Botão $1 ($2)'], [/^Button (S\d): its pin is a link's$/, 'Botão $1: o seu pino é de uma ligação'],
  [/^Potentiometer (R\d+) \(((?:R[A-G]|GP)\d+)\): 0 to 5 V$/, 'Potenciómetro $1 ($2): 0 a 5 V'],
  [/^LED (D\d+) \(((?:R[A-G]|GP)\d+)\)$/, 'LED $1 ($2)'],
  [/^LED (D\d+) \((R[A-G]\d+), (S\d)'s pin too: while the pin is an input, \3's pull-up shows it lit; the real one is almost dark\)$/, 'LED $1 ($2, também o pino de $3: enquanto o pino é uma entrada, o pull-up de $3 mostra-o aceso; o verdadeiro fica quase apagado)'],
  [/^(PIC24\w+), its 8 MHz crystal$/, '$1, o seu cristal de 8 MHz'],
  // (Find Boards in the browser edition, #5586: web/js/bench-build-ui.js)
  [/^(.+): the local server lists the boards connected to its computer \(the browser edition sees only a board it was given, when it programs it\)$/,
    '$1: o servidor local lista as placas ligadas ao seu computador (a edição para navegador só vê uma placa que lhe foi dada, quando a programa)'],
  // (the System Emulator's panel, web/js/bench-emulate-ui.js)
  [/^Try it Properties: Try it runs (every device|.+?)(; (.+))?$/, (m, w, x, models) => `Propriedades do Experimentar: o Experimentar corre ${w === 'every device' ? 'todos os dispositivos' : w}${models ? `; ${models.replace(/(\S+) on its (.+?) model/g, (y, id, mo) => `${id} no seu modelo ${{ 'Behavioral (RTL)': 'Comportamental (RTL)', 'Post-Synthesis': 'Pós-Síntese', 'Post-Translate': 'Pós-Translate', 'Post-Map': 'Pós-Map', 'Post-Place & Route': 'Pós-Place & Route' }[mo] ?? mo}`)}` : ''}`],
  [/^Try it Properties: ([\s\S]+)$/, 'Propriedades do Experimentar: $1'],   // (after the specific one above, #6273)
  // (an FPGA node's constraints, #5601: web/js/bench-constraints-ui.js)
  [/^([A-Za-z]\w*) is not an FPGA$/, '$1 não é uma FPGA'],   // (web/js/menu-device.js, #11302)
  [/^([A-Za-z]\w*): an FPGA with no module$/, '$1: uma FPGA sem módulo'],
  // (a device's folder renamed by hand, a top that is not its own, #11645)
  [/^(Rename Folder: )?(\S+) is the folder of the device (\S+): rename the device in its Properties \(Name\), its folder goes with it$/,
    (m, p, dir, dev) => `${p ? 'Mudar o Nome da Pasta: ' : ''}${dir} é a pasta do dispositivo ${dev}: mude o nome do dispositivo nas suas Propriedades (Nome), a pasta vai com ele`],
  [/^([A-Za-z]\w*): its top module '(.+)' is in (.+), neither in its folder nor in the Library$/, "$1: o seu módulo de topo '$2' está em $3, nem na sua pasta nem na Biblioteca"],
  [/^([A-Za-z]\w*): its top module '(.+)' is in (.+), in no device's folder: its build does not find it; put it in (\S+)\/$/,
    "$1: o seu módulo de topo '$2' está em $3, que não é da pasta de nenhum dispositivo: a implementação não o encontra; ponha-o em $4/"],
  [/^(\S+): no top module \(Set as Top Module on one of its modules\)$/, '$1: sem módulo de topo (Definir como Módulo de Topo num dos seus módulos)'],   // (core/bench-build.js, #7925)
  [/^([A-Za-z]\w*): no FPGA board '(.*)'$/, "$1: não há a placa FPGA '$2'"],
  // (a CPU node's drawing's last badge, #5488: web/js/design.js)
  [/^The device's base language: (.+)$/, 'A linguagem de base do dispositivo: $1'],
  // (a CPU node's drawing's [C], #5486: web/js/design-cpu.js)
  [/^Not made: it has errors: (.+)$/, 'Não gerado: tem erros: $1'], [/^Not updated: (.+)$/, 'Não atualizado: $1'],
  [/^(FPGA|Microcontroller|Serial terminal|Circuit) ([A-Za-z]\w*)$/, (m, k, id) => `${{ FPGA: 'FPGA', Microcontroller: 'Microcontrolador', 'Serial terminal': 'Terminal série', Circuit: 'Circuito' }[k]} ${id}`],
  [/^Link ([A-Za-z]\w*)$/, 'Ligação $1'], [/^Waves \((.+)\)$/, 'Ondas ($1)'],
  [/^(Simulate Bench|Simulate Device \S+|Try it: [\w$]+(?:, [\w$]+)*): compiling…$/, (m, w) => `${runName(w)}: a compilar…`],   // (its console line, #6256)
  // (each FPGA's engine and why, the Board Emulator's notes, #8135: web/js/bench-emu-side.js engineNotes; the note's
  // own words its pattern's, web/js/i18n-console.js)
  [/^(Try it: [\w$]+(?:, [\w$]+)*): ([A-Za-z]\w*): ((?:the design is (?:compiled|simulated) |the event-driven engine by default )[\s\S]+)$/, (m, w, id, x) => `${runName(w)}: ${id}: ${t(x)}`],
  // (an FPGA's Watch: its signals no longer in the design, #8170)
  [/^(Try it: [\w$]+(?:, [\w$]+)*): ([A-Za-z]\w*): (the Watch's signals .+: no longer in the design, left out\.)$/, (m, w, id, x) => `${runName(w)}: ${id}: ${t(x)}`],
  // (each FPGA's clock and what the run does not show, #8496: core/fpga-note.js; the note as under the old view's board)
  [/^(Try it: [\w$]+(?:, [\w$]+)*): ([A-Za-z]\w*): ((?:Clock .+ MHz on the board|Manual clock .+: one edge per press|No clock input found)[\s\S]*)$/, (m, w, id, x) => `${runName(w)}: ${id}: ${t(x)}`],
  [/^Try it \((.+)\)$/, 'Experimentar ($1)'], [/^Simulate \((.+)\)$/, 'Simular ($1)'], [/^1\/(\d+) of real time$/, '1/$1 do tempo real'],
  [/^(\S+): (Behavioral \(RTL\)|Post-Synthesis|Post-Translate|Post-Map|Post-Place & Route)$/, (m, n, x) => `${n}: ${{ 'Behavioral (RTL)': 'Comportamental (RTL)', 'Post-Synthesis': 'Pós-Síntese', 'Post-Translate': 'Pós-Translate', 'Post-Map': 'Pós-Map', 'Post-Place & Route': 'Pós-Place & Route' }[x]}`],
  // (the System's run's time, its Simulation Properties', #5581)
  [/^Run (\d+) ms$/, 'Correr $1 ms'], [/^Run the bench for (\d+) ms$/, 'Correr a bancada durante $1 ms'], [/^New: (\S+)$/, 'Novo: $1'],
  [/^Simulation Properties: (\S+) made, the bench's stimulus file \(its controls and the text typed, at their times\)\.$/,
    'Propriedades da Simulação: $1 criado, o ficheiro de estímulos da bancada (os seus controlos e o texto escrito, nos seus tempos).'],
  [/^Simulation Properties: Simulate Bench runs (every device|.+?) for (\d+) ms(, its stimulus (\S+))?$/,
    (m, w, ms, x, f) => `Propriedades da Simulação: Simular a Bancada corre ${w === 'every device' ? 'todos os dispositivos' : w} durante ${ms} ms${f ? `, os seus estímulos ${f}` : ''}`],
  // (an FPGA node's constraints file, #5581)
  [/^I\/O Pin Planning \((\S+)\)$/, 'Planeamento de Pinos de E/S ($1)'],
  [/^(\S+): no constraints file (\S+) yet: its module's ports are on no pin of its board \(its I\/O Pin Planning\)$/,
    '$1: ainda sem ficheiro de restrições $2: os portos do seu módulo não estão em nenhum pino da sua placa (o seu Planeamento de Pinos de E/S)'],
  [/^(\S+): its constraints file (\S+) cannot be read: (.+)$/, '$1: o seu ficheiro de restrições $2 não pode ser lido: $3'],
  [/^(\S+): its pins (written to|set in) its constraints file (\S+)$/, (m, n, how, f) => `${n}: os seus pinos ${how === 'written to' ? 'escritos no' : 'definidos no'} seu ficheiro de restrições ${f}`],
  [/^(\S+): (\S+): its pins (written to|set in) its constraints file (\S+) \(a bench's pins are in its FPGAs' constraints files now\)\.$/,
    (m, d, n, how, f) => `${d}: ${n}: os seus pinos ${how === 'written to' ? 'escritos no' : 'definidos no'} seu ficheiro de restrições ${f} (os pinos de uma bancada estão agora nos ficheiros de restrições das suas FPGAs).`],
  [/^(\S+): its module's ports are on no pin of its board \(its I\/O Pin Planning\)$/, '$1: os portos do seu módulo não estão em nenhum pino da sua placa (o seu Planeamento de Pinos de E/S)'],
  // (the Emulate task's tree, #5581: a node's firmware and circuit, the System's row, a terminal's; what runs)
  [/^(\S+) \(bench\)$/, '$1 (bancada)'],
  [/^(\S+) runs with the devices it is linked to$/, '$1 corre com os dispositivos a que está ligado'],
  // (a task's tree's rows as the Design pane's, #6537: a bench's, a node with nothing to run in that task)
  [/^(\S+) has nothing to (simulate|run|implement)$/, (m, id, t) => `${id} não tem nada a ${{ simulate: 'simular', run: 'correr', implement: 'implementar' }[t]}`],
  // (the Implement task's tree, #5581's part 4: a firmware given, a node Silinx does not program yet)
  // (an STM32 board's, #6647: web/js/emulator-stm32.js)
  [/^(KEY) \((PA0), 0 while pressed\)$/, '$1 ($2, 0 enquanto premido)'], [/^LED \((PC13), on at 0\)$/, 'LED ($1, aceso a 0)'],   // (the Black Pill's, #10122)
  [/^B1 USER \((P[A-H]\d+), 0 while pressed\)$/, 'B1 USER ($1, 0 enquanto premido)'], [/^(LED|LD2) \((P[A-H]\d+)\)$/, '$1 (pino $2)'],
  // (an MSP430 LaunchPad's, #6648: web/js/emulator-msp430.js)
  [/^(S[12]) \((P\d\.\d), 0 while pressed\)$/, '$1 ($2, 0 enquanto premido)'],
  [/^(D[12]|LED[12]) \((P\d\.\d)\)$/, '$1 (pino $2)'], [/^D3 (red|green|blue) \((P\d\.\d)\)$/, (m, c, p) => `D3 ${{ red: 'vermelho', green: 'verde', blue: 'azul' }[c]} (pino ${p})`],
  // (an MSP430 LaunchPad's Program, #6648: its .hex offered for UniFlash)
  [/^(\S+): download its (\S+) to load it with UniFlash\?$/, '$1: descarregar o seu $2 para o carregar com o UniFlash?'],
  [/^(.+): (\S+): the local server cannot program it: (.+)$/, (m, n, id, r) => `${t(n)}: ${id}: o servidor local não a pode programar: ${t(r)}`],
  [/^(\S+): its firmware (\S+), made outside Silinx: nothing to build$/, '$1: o seu firmware $2, feito fora do Silinx: nada a construir'],
  // (a PIC24's Program, #8492: its .hex offered for MPLAB IPE where Silinx cannot reach its PKOB4)
  [/^(\S+): download its (\S+) to load it with MPLAB IPE\?$/, '$1: descarregar o seu $2 para o carregar com o MPLAB IPE?'],
  [/^the browser edition reaches no PKOB4 \(its protocol is Microchip's own\): load its (\S+) with MPLAB IPE, or program it from the local server$/, 'a edição de navegador não chega a nenhum PKOB4 (o seu protocolo é próprio da Microchip): carregue o seu $1 com o MPLAB IPE, ou programe-o a partir do servidor local'],
  [/^(\S+): it has no program \(a \.py of its folder, its Program\)$/, '$1: não tem programa (um .py da sua pasta, o seu Programa)'],
  // (an FPGA node's model, #5612)
  [/^(Simulate Bench|Simulate Device \S+|Try it: [\w$]+(?:, [\w$]+)*): (\S+)'s (.+) model is not made yet: its flow makes it first\.$/, (m, n, id, mo) => `${runName(n)}: o modelo ${modelPt(mo)} de ${id} ainda não está feito: o seu fluxo fá-lo primeiro.`],
  [/^(Try it: [\w$]+(?:, [\w$]+)*): (\S+)'s (.+) model is out of date: its flow makes it again\.$/, (m, n, id, mo) => `${runName(n)}: o modelo ${modelPt(mo)} de ${id} está desatualizado: o seu fluxo volta a fazê-lo.`],   // (#8118)
  // (a model with a cell that has no model, not run, #8135)
  [/^(Try it: [\w$]+(?:, [\w$]+)*): not run \((\S+)'s (.+) model has errors\)\.$/, (m, n, id, mo) => `${runName(n)}: não executado (o modelo ${modelPt(mo)} de ${id} tem erros).`],
  [/^(Simulate Bench|Simulate Device \S+|Try it: [\w$]+(?:, [\w$]+)*): (\S+)'s (.+) model could not be made$/, (m, n, id, mo) => `${runName(n)}: o modelo ${modelPt(mo)} de ${id} não pôde ser feito`],
  [/^(Simulate Bench|Simulate Device \S+|Try it: [\w$]+(?:, [\w$]+)*): (\S+)'s flow made no (.+) model$/, (m, n, id, mo) => `${runName(n)}: o fluxo de ${id} não fez nenhum modelo ${modelPt(mo)}`],
  // (the emulation's load, #7199: core/emulation-load.js)
  [/^(\d+) (devices?): emulation at ([\d.]+)× real time$/, (m, n, d, r) => `${n} ${d === 'device' ? 'dispositivo' : 'dispositivos'}: emulação a ${r}× o tempo real`],
  [/^(Simulate Bench|Simulate Device \S+|Try it: [\w$]+(?:, [\w$]+)*): the emulation runs at ([\d.]+)× real time \((\d+) (devices?)\), slowed down to keep up(: Silinx on your computer \(its release's zip, run with Node\.js\) runs it faster)?$/,
    (m, w, r, n, d, more) => `${runName(w)}: a emulação corre a ${r}× o tempo real (${n} ${d === 'device' ? 'dispositivo' : 'dispositivos'}), abrandada para acompanhar${more ? ': o Silinx no seu computador (o zip da sua versão, corrido com Node.js) corre-a mais depressa' : ''}`],
  // (a Pico's firmware with no address of its folder: core/bench-sim-rp2040.js, #8560, #8581)
  [/^(Simulate Bench|Simulate Device \S+|Try it: [\w$]+(?:, [\w$]+)*): the Raspberry Pi Pico's firmware has no address here \(neither the local server's \/vendor\/rp2040\/ nor the site's assets\)$/,
    (m, w) => `${runName(w)}: o firmware do Raspberry Pi Pico não tem aqui endereço (nem o /vendor/rp2040/ do servidor local nem os recursos do site)`],
  // (a node's firmware compiled in the browser edition: web/js/bench-firmware-ui.js, #4695 phase 5)
  [/^(.+): the device has no sketch \(an \.ino\) nor assembly program \(an \.asm\) in its folder (.+)\/: write one, or give the device a \.hex made elsewhere$/,
    '$1: o dispositivo não tem sketch (um .ino) nem programa em assembly (um .asm) na sua pasta $2/: escreva um, ou dê ao dispositivo um .hex feito noutro lado'],
  [/^(.+): (\w+): (\d+) assembly files in its folder (.+)\/ \((.+)\): Silinx's assembler builds one, the one named as the device's firmware \(its \.hex\)$/,
    '$1: $2: $3 ficheiros de assembly na sua pasta $4/ ($5): o assembler do Silinx constrói um, o que tem o nome do programa (firmware) do dispositivo (o seu .hex)'],
  [/^PS UART (\S+)$/, 'UART do PS $1'],
  [/^(\S+) Device Status$/, 'Estado do dispositivo $1'], [/^Design Summary \((\S+)\)$/, 'Resumo do Projeto ($1)'],   // (a node's Design Summary, #5632)
  [/^View Memory Report: no report yet for (\S+): run its Build first$/, 'Ver Relatório de Memória: ainda não há relatório de $1: corra primeiro o seu Construir'],   // (#6542)
  [/^(\S+): iMPACT's page is a lone FPGA's: Configure Target Device programs this one$/, '$1: a página do iMPACT é de uma FPGA sozinha: Configurar Dispositivo programa esta'],   // (#11281)
  [/^Set Top Module \((\S+)\)$/, 'Definir Módulo de Topo ($1)'],
  [/^(\S+): it has no module that can be the top yet$/, '$1: ainda não tem nenhum módulo que possa ser o topo'],
  [/^(.+): no report yet: run Implement Design first$/, '$1: ainda não há relatório: corra primeiro Implementar Projeto'],
  [/^(.+): no report yet for (\S+): run its Implement Design first$/, '$1: ainda não há relatório de $2: corra primeiro o seu Implementar Projeto'],   // (a Zynq's PS UART's properties, #4687)
  // (a Zynq's PS program in the browser edition, #4687: compiled there since #5904, loaded and started by the local server)
  [/^(.+): a Zynq's PS program is loaded and started by the local server's OpenOCD for now \(the browser edition compiles it, it does not load it\): run Silinx's server$/,
    '$1: o programa do PS de um Zynq é carregado e arrancado pelo OpenOCD do servidor local, por agora (a edição do navegador compila-o, não o carrega): use o servidor do Silinx'],
  [/^Download BOOT\.bin: no boot image yet: compile the PS program first \(Compile PS Program\)$/, 'Transferir o BOOT.bin: ainda não há imagem de arranque: compile primeiro o programa do PS (Compilar o Programa do PS)'],   // (#4692)
  // (the register map's Header, its map in error: web/js/drawings-regs.js)
  [/^([^:]+): (.+): no header written$/, '$1: $2: cabeçalho não escrito'],
  // (a Python device's module, a name it cannot have, #10769)
  [/^([^:]+): '(\w+)' is a word of Python: no program can import it: no module written$/, "$1: '$2' é uma palavra do Python: nenhum programa o pode importar: módulo não escrito"],
  [/^([^:]+): '(\w+)' is a module of a board's own Python or its program: a program would not import the map's: no module written$/,
    "$1: '$2' é um módulo do próprio Python de uma placa ou o seu programa: um programa não importaria o do mapa: módulo não escrito"],
  [/^([^:]+): (\S+) is (\S+)'s program: no module written$/, '$1: $2 é o programa de $3: módulo não escrito'],
  [/^(\d+) registers? · (\d+) bytes?$/, (m, n, b) => `${n} ${n === '1' ? 'registo' : 'registos'} · ${b} byte${b === '1' ? '' : 's'}`],
  [/^(\d+) wires? · (\d+) links?$/, (m, n, l) => `${n} ${n === '1' ? 'fio' : 'fios'} · ${l} ${l === '1' ? 'ligação' : 'ligações'}`],
  // (the System's simulation refused, its Simulation Properties' refusals, #5652: after the Simulation Properties' own lines)
  [/^cannot simulate (\S+): ([\s\S]*)$/, (m, p, e) => `não foi possível simular ${p}: ${t(e)}`],
  [/^cannot check (\S+): ([\s\S]*)$/, (m, p, e) => `não foi possível verificar ${p}: ${t(e)}`],   // (Check Bench, #6633)
  // (a System document of before opened as a text file, #6678: web/js/bench-doc-note.js)
  [/^(\S+): opened as a text file, not migrated onto a bench: ([\s\S]*)$/, (m, p, e) => `${p}: aberto como ficheiro de texto, não migrado para uma bancada: ${reasons(e)}`],
  [/^the project is not trusted$/, 'o projeto não é de confiança'],
  [/^not a multi-device project$/, 'não é um projeto multidispositivo'],
  [/^not migrated when the project opened$/, 'não migrado quando o projeto abriu'],
  [/^(\S+): a stimulus file is a \.stim\.json$/, '$1: um ficheiro de estímulos é um .stim.json'], [/^(\S+): no such file in the project$/, '$1: não existe esse ficheiro no projeto'],
  [/^Simulation Properties: ([\s\S]+)$/, (m, e) => `Propriedades da Simulação: ${t(e)}`],
  [/^the project '([^']+)' has no device to program on its bench$/, (m, p) => `o projeto '${p}' não tem nenhum dispositivo para programar na sua bancada`],   // (Program's, #7925)
  // (Program All / Program Device refused, web/js/bench-program-ui.js)
  [/^(Program All|Program Device): the bench is not open$/, (m, n) => `${t(n)}: a bancada não está aberta`],
  [/^(Program All|Program Device): no device '([^']+)' to program on the bench$/, (m, n, id) => `${t(n)}: nenhum dispositivo '${id}' para programar na bancada`],
  [/^(\S+): (\S+): the PS's starter program written$/, '$1: $2: o programa inicial do PS escrito'],
  [/^a PS program is a Zynq board's \((the [^()]+)\): this project's board is (\S+)$/, (m, bs, b) => `um programa do PS é de uma placa Zynq (${theBoards(bs)}): a placa deste projeto é ${b}`],
  [/^a PS program is a Zynq board's \((the [^()]+)\): this project's board is none \(a Zynq device of the bench: its PS program in its Properties\)$/, (m, bs) => `um programa do PS é de uma placa Zynq (${theBoards(bs)}): este projeto não tem placa (um dispositivo Zynq da bancada: o seu programa do PS nas suas Propriedades)`],
  // (a processor board's bench, #5898, #6322, #6466: core/processor-shield.js)
  [/^(.+): a bench for its (.+), (\S+): place parts and shields on it and wire them to the board's pins; its Try it runs the board with it\.$/,
    "$1: uma bancada para a sua $2, $3: coloque peças e shields nela e ligue-os aos pinos da placa; o seu Experimentar corre a placa com ela."],
  [/^(.+): a bench is made for a processor board alone \(an Arduino, a Raspberry Pi Pico or an ESP32\)$/, "$1: uma bancada é feita para uma placa de processador sozinha (um Arduino, um Raspberry Pi Pico ou um ESP32)"],
  [/^(.+): the (.+) has its own buttons and display, and no bench$/, '$1: a $2 tem os seus próprios botões e mostrador, e nenhuma bancada'],
  [/^(.+) has a bench already: (\S+)$/, '$1 já tem uma bancada: $2'],
  [/^(.+): its bench has no device of its board$/, '$1: a sua bancada não tem nenhum dispositivo da sua placa'],
  // (a stimulus's assertions, #6555: core/bench-expect.js)
  [/^stimulus: expect\[(\d+)\]: (\S+) is (\S+) at (.+), as expected$/, 'estímulo: expect[$1]: $2 está a $3 aos $4, como esperado'],
  [/^stimulus: expect\[(\d+)\]: (\S+) is (\S+) at (.+), not (\S+)$/, 'estímulo: expect[$1]: $2 está a $3 aos $4, não a $5'],
  [/^stimulus: expect\[(\d+)\]: terminal (\S+) has received (".*") by (.+), as expected$/, 'estímulo: expect[$1]: o terminal $2 recebeu $3 até aos $4, como esperado'],
  [/^stimulus: expect\[(\d+)\]: terminal (\S+) has not received (".*") by (.+) \(it has (".*")\)$/, 'estímulo: expect[$1]: o terminal $2 não recebeu $3 até aos $4 (tem $5)'],
  [/^Registers of (\S+) at (.+)$/, 'Registos de $1 aos $2'],
  // (a node still starting when the run ended, #8606: core/bench-run.js startingText)
  [/^(\S+) was still starting when the run ended at (.+) \(its (\S+) firmware boots in about (\d+) ms\): run it for (\d+) ms or more$/, '$1 ainda estava a arrancar quando a simulação terminou aos $2 (o seu firmware $3 arranca em cerca de $4 ms): simule durante $5 ms ou mais'],
  [/^(\S+) was still starting when the run ended at (.+): run it for longer$/, '$1 ainda estava a arrancar quando a simulação terminou aos $2: simule durante mais tempo'],   // (a processor's registers when its run stops, #6558)
  // (a System run's own lines, its views' console, #6274: the run's name, then its line; the general one last, its line
  // translated by the patterns above, an engine's text as it is)
  // (a run's circuits' lines, the tail of its lines, #9165: core/bench-run.js systemReport's lamps, LCDs, OLEDs, buzzers)
  [/^circuit ([A-Za-z]\w*): (\S+ (?:on|off)(?:, lit \d+ time\(s\)|, never lit)(?:; \S+ (?:on|off)(?:, lit \d+ time\(s\)|, never lit))*)$/, (m, id, ls) =>
    `circuito ${id}: ${ls.split('; ').map(l => l.replace(/^(\S+) (on|off)/, (x, k, o) => `${k} ${o === 'on' ? 'aceso' : 'apagado'}`).replace(/, lit (\d+) time\(s\)$/, ', aceso $1 vez(es)').replace(/, never lit$/, ', nunca aceso')).join('; ')}`],
  [/^circuit ([A-Za-z]\w*): no lamps$/, 'circuito $1: sem lâmpadas'],
  [/^circuit ([A-Za-z]\w*): (\S+) off$/, 'circuito $1: $2 desligado'],
  [/^circuit ([A-Za-z]\w*): (\S+) on, (\d+) pixel\(s\) lit$/, 'circuito $1: $2 ligado, $3 píxel(eis) aceso(s)'],
  [/^circuit ([A-Za-z]\w*): (\S+) sounds at (\S+) Hz$/, 'circuito $1: $2 soa a $3 Hz'],
  [/^circuit ([A-Za-z]\w*): (\S+) is silent$/, 'circuito $1: $2 está silencioso'],
  [/^circuit ([A-Za-z]\w*): (\S+) ((?:\|[^|]*\|)+)$/, 'circuito $1: $2 $3'],
  [/^(Simulate Bench|Simulate Device \S+|Try it: [\w$]+(?:, [\w$]+)*): paused at (.+)\.$/, (m, n, at) => `${runName(n)}: em pausa a ${at}.`],
  [/^(Simulate Bench|Simulate Device \S+|Try it: [\w$]+(?:, [\w$]+)*): (.+) ready, (\d+) (wire|board)\(s\)\.$/,
    (m, n, ids, k, w) => `${runName(n)}: ${ids} pronto(s), ${k} ${w === 'wire' ? 'fio(s)' : 'placa(s)'}.`],
  [/^(Simulate Bench|Simulate Device \S+|Try it: [\w$]+(?:, [\w$]+)*): ([\s\S]+)$/, (m, n, line) => `${runName(n)}: ${t(line)}`],
];
