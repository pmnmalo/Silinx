// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Portuguese of the devices' fidelity notes (#5499): what each engine models, approximates and leaves out (the
// …_FIDELITY lists beside the engines, core/bench-kinds.js), as Part Info shows them and the console says them when a
// bench runs (core/bench-fidelity.js), and the warnings of a program that uses what its engine leaves out. Loaded after
// start-up (web/js/i18n.js lateDictionaries). test/i18n-fidelity.test.js reads the English from the code: a new note or
// warning with no Portuguese here fails.
import { escRegExp } from '../../core/escape.js';
import { t } from './i18n.js';   // (read only inside the patterns' functions: no cycle at load time)

// the engines' notes, and those of the boards with a processing system
const NOTES = {
  // core/bench-kinds.js: PS_BOARD_FIDELITY
  "its LEDs, RGB LEDs, switches and buttons on the programmable logic, and its Pmods' and headers' pins as Silinx has them":
    'os seus LEDs, LEDs RGB, interruptores e botões na lógica programável, e os pinos dos seus Pmods e conectores como o Silinx os tem',
  "its processing system's LED LD4, a pin of the run, not lit on the board's drawing": 'o LED LD4 do seu sistema de processamento, um pino da simulação, não aceso no desenho da placa',
  "its processing system's buttons BTN4 and BTN5 and its Pmod JF, its HDMI ports, its audio codec, its analog inputs, its camera connector, Ethernet, USB host, the microSD card, the DDR memory and the QSPI flash":
    'os botões BTN4 e BTN5 e o Pmod JF do seu sistema de processamento, as suas portas HDMI, o seu codec de áudio, as suas entradas analógicas, o seu conector de câmara, a Ethernet, o USB anfitrião, o cartão microSD, a memória DDR e a flash QSPI',
  'its HDMI ports, its audio output, its analog inputs, Ethernet, USB host, the microSD card, the DDR memory and the QSPI flash':
    'as suas portas HDMI, a sua saída de áudio, as suas entradas analógicas, a Ethernet, o USB anfitrião, o cartão microSD, a memória DDR e a flash QSPI',
  'its HDMI ports, its microphone, its audio output, its analog inputs, Ethernet, USB host, the microSD card, the DDR memory and the QSPI flash':
    'as suas portas HDMI, o seu microfone, a sua saída de áudio, as suas entradas analógicas, a Ethernet, o USB anfitrião, o cartão microSD, a memória DDR e a flash QSPI',
  // an FPGA's: the compiled engine, the event-driven one
  "the design's registers and logic, cycle by cycle, at its main clock": 'os registos e a lógica do projeto, ciclo a ciclo, ao seu relógio principal',
  'an input is seen at the first rising edge after it is set; an unknown or high-impedance input is 0 (two states)': 'uma entrada é vista no primeiro flanco ascendente depois de mudar; uma entrada desconhecida ou em alta impedância é 0 (dois estados)',
  "the gates' and wires' delays; clocks other than the main one": 'os atrasos das portas e das ligações; os relógios além do principal',
  "the design's signals with their unknown and high-impedance values, its delays, the clocks it makes of its main one": 'os sinais do projeto com os seus valores desconhecidos e de alta impedância, os seus atrasos, os relógios que faz do seu principal',
  'the registers with no initial value start at 0, as on the FPGA': 'os registos sem valor inicial começam a 0, como na FPGA',
  "the board's clocks other than the main one; the speed of the board: it is for short windows": 'os relógios da placa além do principal; a velocidade da placa: serve para janelas curtas',
  // a circuit's
  "the circuit's digital parts, event by event in ns, each IC with its delay": 'as peças digitais do circuito, evento a evento em ns, cada circuito integrado com o seu atraso',
  "an analog part's nodes: their voltages solved as a circuit, its capacitors stepped in time": 'os nós de uma peça analógica: as suas tensões resolvidas como um circuito, os seus condensadores passo a passo no tempo',
  'a pin pulled up is a weak 1; a short is said once a net': 'um pino com pull-up é um 1 fraco; um curto-circuito é dito uma vez por ligação',
  "a digital net's voltages, currents, rise and fall times: its levels only": 'as tensões, as correntes e os tempos de subida e de descida de uma ligação digital: só os seus níveis',
  // an Arduino's
  "the ATmega328P at 16 MHz, instruction by instruction: its GPIO ports, timers 0, 1 and 2 (timer 1's input capture), sleep modes, watchdog (its interrupt, its reset), USART, SPI, TWI, ADC and EEPROM; on a board, MCUSR and the watchdog as its bootloader (Optiboot) leaves them, both 0":
    'o ATmega328P a 16 MHz, instrução a instrução: os seus portos GPIO, os temporizadores 0, 1 e 2 (a captura de entrada do temporizador 1), os modos de suspensão, o watchdog (a sua interrupção, o seu reset), a USART, o SPI, o TWI, o ADC e a EEPROM; numa placa, MCUSR e o watchdog como o seu bootloader (Optiboot) os deixa, ambos a 0',
  "the USART's, SPI's and TWI's pins as their waveforms at the program's settings; the ADC's inputs at their circuit's voltages, else A0..A5 at 0 V or VCC, their pins' levels, a Nano's A6 and A7 at 0 V; a USART, SPI or TWI byte begun before a deep sleep, whole on its pins":
    'os pinos da USART, do SPI e do TWI como as suas formas de onda com a configuração do programa; as entradas do ADC às tensões do seu circuito, senão A0..A5 a 0 V ou VCC, os níveis dos seus pinos, e A6 e A7 de um Nano a 0 V; um byte da USART, do SPI ou do TWI começado antes de uma suspensão profunda, inteiro nos seus pinos',
  "SPI and TWI as a peripheral (master only); the rest of the board's bootloader (its registers, its stack, its uploads); the analog comparator; timer 2's own crystal":
    'o SPI e o TWI como periférico (só como mestre); o resto do bootloader da placa (os seus registos, a sua pilha, os seus carregamentos); o comparador analógico; o cristal próprio do temporizador 2',
  // a Pico's: MicroPython, CircuitPython, C
  "the RP2040's core 0 at 125 MHz, instruction by instruction, running MicroPython's own firmware (v1.24.1) and its bootrom: GPIO, PWM, PIO, timers, UARTs, SPI and I²C masters (machine.SPI, machine.I2C), the USB serial port of its REPL":
    'o núcleo 0 do RP2040 a 125 MHz, instrução a instrução, a correr o próprio firmware do MicroPython (v1.24.1) e a sua bootrom: GPIO, PWM, PIO, temporizadores, UARTs, mestres SPI e I²C (machine.SPI, machine.I2C), a porta série USB da sua REPL',
  "a UART's pins as its frames' bits at the program's baud; its TX FIFO as one that never fills; an ADC input at its circuit's voltage, else its pin's level, 0 V or 3.3 V; its file system, with its folder's other files (its modules, its data), as a LittleFS in its RAM; a debugged program with a hook on each line, each some µs more":
    'os pinos de uma UART como os bits das suas tramas ao baud do programa; o seu FIFO de TX como um que nunca enche; uma entrada do ADC à tensão do seu circuito, senão ao nível do seu pino, 0 V ou 3,3 V; o seu sistema de ficheiros, com os outros ficheiros da sua pasta (os seus módulos, os seus dados), como um LittleFS na sua RAM; um programa em depuração com um gancho em cada linha, mais alguns µs em cada uma',
  "the second core (_thread), SPI's and I²C's peripheral modes (rp2040js: masters only), I²C's clock stretching, the flash's file system kept between runs":
    'o segundo núcleo (_thread), os modos periférico do SPI e do I²C (rp2040js: só mestres), o prolongamento do relógio (clock stretching) do I²C, o sistema de ficheiros da flash guardado entre execuções',
  "the RP2040's core 0 at 125 MHz, instruction by instruction, running CircuitPython's own firmware (10.3.2) and its bootrom: GPIO (digitalio), PWM (pwmio), timers (time), UARTs (busio.UART), SPI and I²C masters (busio.SPI, busio.I2C), the USB serial port of its console and REPL, its CIRCUITPY drive with code.py":
    'o núcleo 0 do RP2040 a 125 MHz, instrução a instrução, a correr o próprio firmware do CircuitPython (10.3.2) e a sua bootrom: GPIO (digitalio), PWM (pwmio), temporizadores (time), UARTs (busio.UART), mestres SPI e I²C (busio.SPI, busio.I2C), a porta série USB da sua consola e REPL, a sua unidade CIRCUITPY com code.py',
  "a UART's pins as its frames' bits at the program's baud; its TX FIFO as one that never fills; an ADC input (analogio.AnalogIn) at its circuit's voltage, else its pin's level, 0 V or 3.3 V; its start as a board's already connected (no wait for the reset button, the console from code.py's first line)":
    'os pinos de uma UART como os bits das suas tramas ao baud do programa; o seu FIFO de TX como um que nunca enche; uma entrada do ADC (analogio.AnalogIn) à tensão do seu circuito, senão ao nível do seu pino, 0 V ou 3,3 V; o seu arranque como o de uma placa já ligada (sem esperar pelo botão de reset, a consola desde a primeira linha de code.py)',
  "SPI's and I²C's peripheral modes (rp2040js: masters only), I²C's clock stretching, the drive's writes (its flash is read only), USB's drive, keyboard and MIDI":
    'os modos periférico do SPI e do I²C (rp2040js: só mestres), o prolongamento do relógio (clock stretching) do I²C, as escritas na unidade (a sua flash é só de leitura), a unidade, o teclado e o MIDI do USB',
  "the RP2040's core 0, instruction by instruction from boot2 at the clocks the program sets (125 MHz by Silinx's SystemInit), with its bootrom: GPIO, PWM, PIO, DMA, timers, UARTs with their TX FIFOs, SPI and I²C masters, ADC":
    'o núcleo 0 do RP2040, instrução a instrução desde o boot2, aos relógios que o programa configura (125 MHz com o SystemInit do Silinx), com a sua bootrom: GPIO, PWM, PIO, DMA, temporizadores, UARTs com os seus FIFOs de TX, mestres SPI e I²C, ADC',
  "a UART's pins as its frames' bits at the program's baud; the flash with no wait states; SysTick on clk_sys whatever its CLKSOURCE (the board's reference is the watchdog's 1 µs tick); an ADC input at its circuit's voltage, else its pin's level, 0 V or 3.3 V":
    'os pinos de uma UART como os bits das suas tramas ao baud do programa; a flash sem ciclos de espera; o SysTick em clk_sys seja qual for o seu CLKSOURCE (a referência da placa é o tique de 1 µs do watchdog); uma entrada do ADC à tensão do seu circuito, senão ao nível do seu pino, 0 V ou 3,3 V',
  "the USB port, the Pico W's wireless chip (its Wi-Fi and its LED), the second core, SPI's and I²C's peripheral modes (rp2040js: masters only), I²C's clock stretching, a bus fault's HardFault, a clk_sys the program stops (its last frequency is kept; the board stops)":
    'a porta USB, o chip sem fios do Pico W (o seu Wi-Fi e o seu LED), o segundo núcleo, os modos periférico do SPI e do I²C (rp2040js: só mestres), o prolongamento do relógio (clock stretching) do I²C, o HardFault de um erro de barramento, um clk_sys que o programa para (mantém-se a sua última frequência; a placa para)',
  // a Pico 2's: MicroPython, CircuitPython, behavioural
  "the RP2350's core 0, its Cortex-M33 at 150 MHz, instruction by instruction (silinx-cortexm), running MicroPython's own firmware (v1.24.1): GPIO, timers, UARTs as their frames on the pins, SPI and I²C masters as their pins' waveforms and the DMA that moves a long transfer, PWM on its pins, the ADC and its temperature sensor, the USB serial port of its REPL":
    'o núcleo 0 do RP2350, o seu Cortex-M33 a 150 MHz, instrução a instrução (silinx-cortexm), a correr o próprio firmware do MicroPython (v1.24.1): GPIO, temporizadores, UARTs como as suas tramas nos pinos, mestres SPI e I²C como as formas de onda dos seus pinos e o DMA que move uma transferência longa, PWM nos seus pinos, o ADC e o seu sensor de temperatura, a porta série USB da sua REPL',
  "its boot ROM (emulated, not run: the image's boot and the ROM functions MicroPython calls), its file system, with its folder's other files, as a LittleFS in its RAM; an ADC input at its circuit's voltage, else its pin's level, 0 V or 3.3 V, the temperature sensor at 27 °C; a debugged program with a hook on each line, each some µs more":
    'a sua ROM de arranque (emulada, não executada: o arranque da imagem e as funções da ROM que o MicroPython chama), o seu sistema de ficheiros, com os outros ficheiros da sua pasta, como um LittleFS na sua RAM; uma entrada do ADC à tensão do seu circuito, senão ao nível do seu pino, 0 V ou 3,3 V, o sensor de temperatura a 27 °C; um programa em depuração com um gancho em cada linha, mais alguns µs em cada uma',
  "the second core (_thread) and PIO (each said when the program reaches it), the DMA's other requests (PIO's, HSTX's…), the SPI's and I²C's peripheral modes and clock stretching, the RISC-V cores, the flash's file system kept between runs":
    'o segundo núcleo (_thread) e o PIO (cada um dito quando o programa lá chega), os outros pedidos do DMA (os do PIO, do HSTX…), os modos periférico e o prolongamento do relógio (clock stretching) do SPI e do I²C, os núcleos RISC-V, o sistema de ficheiros da flash guardado entre execuções',
  "the RP2350's core 0, its Cortex-M33 at 150 MHz, instruction by instruction (silinx-cortexm), running CircuitPython's own firmware (10.3.2): GPIO (digitalio), timers (time), UARTs (busio.UART), SPI and I²C masters (busio.SPI, busio.I2C) as their pins' waveforms and the DMA that moves a long transfer, PWM (pwmio) on its pins and its audio (audiopwmio, by the DMA's pacing timers), the ADC (analogio, analogbufio) and its temperature sensor, the USB serial port of its console and REPL, its CIRCUITPY drive with code.py":
    'o núcleo 0 do RP2350, o seu Cortex-M33 a 150 MHz, instrução a instrução (silinx-cortexm), a correr o próprio firmware do CircuitPython (10.3.2): GPIO (digitalio), temporizadores (time), UARTs (busio.UART), mestres SPI e I²C (busio.SPI, busio.I2C) como as formas de onda dos seus pinos e o DMA que move uma transferência longa, PWM (pwmio) nos seus pinos e o seu áudio (audiopwmio, pelos temporizadores de cadência do DMA), o ADC (analogio, analogbufio) e o seu sensor de temperatura, a porta série USB da sua consola e REPL, a sua unidade CIRCUITPY com code.py',
  "its boot ROM (emulated, not run), its drive made anew for each run, with its folder's other files; an ADC input at its circuit's voltage, else its pin's level, 0 V or 3.3 V, the temperature sensor at 27 °C; a debugged program with a hook on each line, each some µs more":
    'a sua ROM de arranque (emulada, não executada), a sua unidade feita de novo para cada execução, com os outros ficheiros da sua pasta; uma entrada do ADC à tensão do seu circuito, senão ao nível do seu pino, 0 V ou 3,3 V, o sensor de temperatura a 27 °C; um programa em depuração com um gancho em cada linha, mais alguns µs em cada uma',
  "the second core and PIO (each said when the program reaches it), the DMA's other requests (PIO's, HSTX's…), the SPI's and I²C's peripheral modes and clock stretching, the drive's USB mass storage, the RISC-V cores":
    'o segundo núcleo e o PIO (cada um dito quando o programa lá chega), os outros pedidos do DMA (os do PIO, do HSTX…), os modos periférico e o prolongamento do relógio (clock stretching) do SPI e do I²C, a unidade como armazenamento USB, os núcleos RISC-V',
  "a Raspberry Pi Pico 2 in MicroPython, behavioural: MicroPython's WebAssembly port runs the program with Silinx's machine (the RP2 port's Pin, UART, Timer, PWM, ADC, SPI, I2C) and time; each line of Python 1 µs, a sleep its time":
    'um Raspberry Pi Pico 2 em MicroPython, comportamental: a versão WebAssembly do MicroPython corre o programa com o machine do Silinx (Pin, UART, Timer, PWM, ADC, SPI, I2C da versão RP2) e o time; cada linha de Python 1 µs, um sleep o seu tempo',
  "the timing of the program (a line's time, not the RP2350's), a UART's, a PWM's, SPI's and I²C's pins as their waveforms at the program's rates, a Timer's callback between two lines (its own lines untimed), an ADC's reading its pin's logic level (0 or full scale), its temperature sensor 27 °C":
    'a temporização do programa (o tempo de uma linha, não o do RP2350), os pinos de uma UART, de um PWM, do SPI e do I²C como as suas formas de onda aos ritmos do programa, a chamada de um Timer entre duas linhas (as suas próprias linhas sem tempo), a leitura de um ADC o nível lógico do seu pino (0 ou fundo de escala), o seu sensor de temperatura a 27 °C',
  'interrupts (Pin.irq), the PIO state machines, analog voltages, SPI and I²C peripheral modes, the second core, the real firmware (its Cortex-M33 and Hazard3 cores not run)':
    'as interrupções (Pin.irq), as máquinas de estados do PIO, as tensões analógicas, os modos periférico do SPI e do I²C, o segundo núcleo, o firmware real (os seus núcleos Cortex-M33 e Hazard3 não correm)',
  // an ESP32's, an ESP32-C3's
  "an ESP32 DevKitC in MicroPython, behavioural: MicroPython's WebAssembly port runs the program with Silinx's machine (Pin, UART, Timer, PWM, ADC, SPI, I2C) and time; each line of Python 1 µs, a sleep its time":
    'um ESP32 DevKitC em MicroPython, comportamental: a versão WebAssembly do MicroPython corre o programa com o machine do Silinx (Pin, UART, Timer, PWM, ADC, SPI, I2C) e o time; cada linha de Python 1 µs, um sleep o seu tempo',
  "the timing of the program (a line's time, not the Xtensa's), a UART's, a PWM's, SPI's and I²C's pins as their waveforms at the program's rates, a Timer's callback between two lines (its own lines untimed), an ADC's reading its pin's logic level (0 or full scale)":
    'a temporização do programa (o tempo de uma linha, não o do Xtensa), os pinos de uma UART, de um PWM, do SPI e do I²C como as suas formas de onda aos ritmos do programa, a chamada de um Timer entre duas linhas (as suas próprias linhas sem tempo), a leitura de um ADC o nível lógico do seu pino (0 ou fundo de escala)',
  "interrupts (Pin.irq), analog voltages, SPI and I²C peripheral modes, Wi-Fi but through the bench's network cables, the real firmware":
    'as interrupções (Pin.irq), as tensões analógicas, os modos periférico do SPI e do I²C, o Wi-Fi a não ser pelos cabos de rede da bancada, o firmware real',
  "the ESP32-C3's RISC-V core (RV32IMC) instruction by instruction at the CPU's clock as the program sets it: its exceptions, its interrupts and their priorities":
    'o núcleo RISC-V do ESP32-C3 (RV32IMC) instrução a instrução, ao relógio da CPU que o programa configura: as suas exceções, as suas interrupções e as suas prioridades',
  "its GPIO with the GPIO matrix, the pulls and the pins' interrupts, UART0 and UART1, the system timer, the interrupt matrix, and the watchdogs, on after a reset as on the chip":
    'o seu GPIO com a matriz de GPIO, os pull-ups e pull-downs e as interrupções dos pinos, a UART0 e a UART1, o temporizador do sistema, a matriz de interrupções, e os watchdogs, ligados depois de um reset como no chip',
  "the instructions' cycles: Espressif gives none; one each, 3 for a jump or a taken branch, 33 for a division, no cache and no flash wait states":
    'os ciclos das instruções: a Espressif não os dá; um cada, 3 num salto, 33 numa divisão, sem cache nem ciclos de espera da flash',
  'the clocks: they change at once, the RC oscillators at their nominal frequencies': 'os relógios: mudam de imediato, os osciladores RC às suas frequências nominais',
  "the chip's ROM and its boot, the flash (a program is in the SRAM), the memory protection": 'a ROM do chip e o seu arranque, a flash (um programa está na SRAM), a proteção de memória',
  "the timer groups' timers, the LED PWM, SPI, I²C, the ADC, RMT, the DMA, the USB serial port, Wi-Fi and Bluetooth: each said when a program uses it (its registers read 0)":
    'os temporizadores dos grupos, o PWM dos LEDs, o SPI, o I²C, o ADC, o RMT, o DMA, a porta série USB, o Wi-Fi e o Bluetooth: cada um dito quando um programa o usa (os seus registos leem 0)',
  // an MSP430's
  "the MSP430 or MSP430X CPU instruction by instruction at MCLK, each instruction's cycles by TI's tables, its interrupts and low-power modes":
    'a CPU MSP430 ou MSP430X instrução a instrução a MCLK, os ciclos de cada instrução pelas tabelas da TI, as suas interrupções e modos de baixo consumo',
  "the device's clocks, watchdog, ports with their pin interrupts and functions, Timer_A (PWM, compare, capture), UARTs, SPI and I²C masters, ADC, (the G2553's) Comparator_A+ and flash controller, (the FR2433's) RTC counter and MPY32":
    'os relógios do dispositivo, o watchdog, os portos com as interrupções e as funções dos seus pinos, o Timer_A (PWM, comparação, captura), as UARTs, os mestres SPI e I²C, o ADC, o Comparator_A+ e o controlador da flash (do G2553), o contador RTC e o MPY32 (do FR2433)',
  "the DCO at its calibrated or typical frequency (no spread, no drift), the FLL locked at once, a UART's received bit sampled once at its middle, an I²C slave answering in time (no clock stretching)":
    'o DCO à sua frequência calibrada ou típica (sem dispersão nem deriva), a FLL sincronizada de imediato, um bit recebido por uma UART amostrado uma vez a meio, um periférico I²C que responde a tempo (sem prolongar o relógio)',
  "SPI's and I²C's slave modes, the FR2433's CRC, the LPMx.5 modes": 'os modos periférico do SPI e do I²C, o CRC do FR2433, os modos LPMx.5',
  // a micro:bit's
  "a BBC micro:bit v2 in MicroPython, behavioural: MicroPython's WebAssembly port runs the program with Silinx's microbit (its pins, buttons A and B, the display and Image, UART, I²C and SPI, music and audio's sounds, the radio between the run's micro:bits) and utime; each line of Python 1 µs, a sleep its time":
    'um BBC micro:bit v2 em MicroPython, comportamental: a versão WebAssembly do MicroPython corre o programa com o microbit do Silinx (os seus pinos, os botões A e B, o ecrã e Image, UART, I²C e SPI, os sons de music e de audio, o rádio entre os micro:bits da execução) e o utime; cada linha de Python 1 µs, um sleep o seu tempo',
  "the timing of the program (a line's time, not the Cortex-M4's), the display's LEDs as their brightness (not their rows' and columns' multiplexing), write_analog as its pin's PWM, a pin's analog level as 0 or 1023, a touch as its pin to GND, scrolled text's spacing; its sensors as the values set from outside: the accelerometer's x, y and z (its gestures the micro:bit DAL's), a shake, the compass (calibrated at once), the touch logo, the light level, the microphone's level, the temperature":
    'a temporização do programa (o tempo de uma linha, não o do Cortex-M4), os LEDs do ecrã como o seu brilho (não a multiplexagem das suas linhas e colunas), write_analog como o PWM do seu pino, o nível analógico de um pino como 0 ou 1023, um toque como o seu pino a GND, o espaçamento do texto a deslizar; os seus sensores como os valores dados de fora: x, y e z do acelerómetro (os seus gestos os do DAL do micro:bit), um abanão, a bússola (calibrada de imediato), o logótipo tátil, o nível de luz, o nível do microfone, a temperatura',
  'audio frames (audio.play of an AudioFrame), speech, interrupts, the real firmware': 'as tramas de áudio (audio.play de um AudioFrame), speech, as interrupções, o firmware real',
  // a PIC16F877A's
  "the PIC16F877A instruction by instruction at Fosc / 4: its ports, Timer0, Timer1 and Timer2, the USART's asynchronous mode, interrupts, Sleep, resets and configuration word, from its data sheet (DS39582C), not yet checked against MPLAB X's simulator":
    'o PIC16F877A instrução a instrução a Fosc / 4: os seus portos, Timer0, Timer1 e Timer2, o modo assíncrono da USART, as interrupções, o Sleep, os resets e a palavra de configuração, pela sua folha de dados (DS39582C), ainda não comparados com o simulador do MPLAB X',
  "the watchdog's time-out, its typical 18 ms (7 to 33 ms on a real device)": 'o tempo do watchdog, os seus 18 ms típicos (7 a 33 ms num dispositivo real)',
  "a bit the USART receives, read once at its middle, not by three samples' majority": 'um bit que a USART recebe, lido uma vez a meio, não pela maioria de três amostras',
  "what is unknown after a power-on (the RAM, the ports' latches), 0": 'o que é desconhecido depois de ligar a alimentação (a RAM, os registos de saída dos portos), 0',
  "the A/D converter, the CCP modules, the MSSP (SPI, I²C), the data EEPROM, the comparators and their reference, the Parallel Slave Port, the USART's synchronous modes":
    'o conversor A/D, os módulos CCP, o MSSP (SPI, I²C), a EEPROM de dados, os comparadores e a sua referência, o Parallel Slave Port, os modos síncronos da USART',
  "the MCLR pin, Timer1's own crystal, the pins' voltages and currents": 'o pino MCLR, o cristal próprio do Timer1, as tensões e as correntes dos pinos',
  // an Explorer 16/32's PIC24
  "the PIC24FJ1024GB610 instruction by instruction at Fcy (its configuration words' oscillator): its ports, PPS, timers, input capture and output compare, UARTs, A/D converter, PMP, interrupts and watchdog":
    'o PIC24FJ1024GB610 instrução a instrução a Fcy (o oscilador das suas palavras de configuração): os seus portos, o PPS, os temporizadores, a captura de entrada e a comparação de saída, as UARTs, o conversor A/D, o PMP, as interrupções e o watchdog',
  "the Explorer 16/32 around it: its buttons' pull-ups, the potentiometer (AN5), the temperature sensor (AN4), the 16x2 LCD on the PMP, the 25LC256 EEPROM on SPI":
    'a Explorer 16/32 à sua volta: os pull-ups dos seus botões, o potenciómetro (AN5), o sensor de temperatura (AN4), o LCD 16x2 no PMP, a EEPROM 25LC256 no SPI',
  "a UART's pins as its frames' bits at the program's baud": 'os pinos de uma UART como os bits das suas tramas ao baud do programa',
  "an SPI master's SCK and SDO as its words' bits at its rate and mode, SDI read at its sampling edges; an I²C master's SCL and SDA, open drain, as its events' bits at its rate, no clock stretching":
    'SCK e SDO de um mestre SPI como os bits das suas palavras ao seu ritmo e no seu modo, SDI lido nos seus flancos de amostragem; SCL e SDA de um mestre I²C, em dreno aberto, como os bits dos seus eventos ao seu ritmo, sem prolongamento do relógio',
  "the PMP's pin waveforms; SPI's and I²C's slave modes": 'as formas de onda dos pinos do PMP; os modos periférico do SPI e do I²C',
  // an STM32's
  "the Cortex-M3 or Cortex-M4F instruction by instruction at HCLK (as its RCC sets it): its exceptions, NVIC, SysTick, the M4's DSP instructions and FPU":
    'o Cortex-M3 ou o Cortex-M4F instrução a instrução a HCLK (como o seu RCC o configura): as suas exceções, o NVIC, o SysTick, as instruções DSP e a FPU do M4',
  "the part's RCC, GPIO with their alternate functions, EXTI, USARTs, timers (PWM, output compare, input capture), ADC1, and SPI1 and I2C1 as masters":
    'o RCC da peça, os GPIO com as suas funções alternativas, o EXTI, as USARTs, os temporizadores (PWM, comparação de saída, captura de entrada), o ADC1, e o SPI1 e o I2C1 como mestres',
  "the instructions' cycles as the Cortex-M3 and M4 manuals give them, a taken branch's pipeline refill one cycle, no flash wait states":
    'os ciclos das instruções como os manuais do Cortex-M3 e do M4 os dão, o reenchimento do pipeline num salto um ciclo, sem ciclos de espera da flash',
  "SPI1's and I2C1's slave modes, their CRC and PEC, SMBus, the other SPIs and I²Cs, DMA, the RTC, the watchdogs, the low-power modes' clocks: each said (the peripherals' registers read 0)":
    'os modos periférico do SPI1 e do I2C1, os seus CRC e PEC, o SMBus, os outros SPI e I²C, o DMA, o RTC, os watchdogs, os relógios dos modos de baixo consumo: cada um dito (os registos dos periféricos leem 0)',
  // a terminal's, a broker's, a real board's, a Zynq's PS's
  'a serial terminal: a UART at its baud and frame, the bytes it receives decoded at its own settings': 'um terminal série: uma UART ao seu baud e trama, os bytes que recebe descodificados com a sua própria configuração',
  'an MQTT 3.1.1 broker: connect, subscribe and unsubscribe (+ and # filters), publish, retained messages': 'um broker MQTT 3.1.1: ligar, subscrever e cancelar a subscrição (filtros + e #), publicar, mensagens retidas',
  'QoS 1 and 2, sessions kept between connections, last will, authentication, TLS': 'QoS 1 e 2, as sessões guardadas entre ligações, a última vontade (last will), a autenticação, TLS',
  "the device itself, outside the simulation: its UART's bytes, both ways, at its baud and frame": 'o próprio dispositivo, fora da simulação: os bytes da sua UART, nos dois sentidos, ao seu baud e trama',
  'the times of its bytes: when they reach the bench, some milliseconds after they were sent; the bench runs in real time, and a run is not repeated the same':
    'os tempos dos seus bytes: quando chegam à bancada, alguns milissegundos depois de enviados; a bancada corre em tempo real, e uma execução não se repete igual',
  'its other pins': 'os seus outros pinos',
  "a Zynq's processing system, behavioural: Silinx's C interpreter runs the program's bare-metal C, its memory-mapped registers the PS's model's (its UART, GPIO banks 0, 2 and 3, M_AXI_GP0's window), the PS as Silinx's ps7_init sets it up":
    'o sistema de processamento de um Zynq, comportamental: o interpretador de C do Silinx corre o C sem sistema operativo do programa, os seus registos mapeados em memória os do modelo do PS (a sua UART, os bancos de GPIO 0, 2 e 3, a janela de M_AXI_GP0), o PS como o ps7_init do Silinx o configura',
  "the program's timing: each step of the interpreter one clock of the Cortex-A9, not its instructions' cycles; the UART's frames at the baud its registers make; a function in the PL cycle by cycle at FCLK0, the AXI transfers of its registers taking no time":
    'a temporização do programa: cada passo do interpretador um ciclo de relógio do Cortex-A9, não os ciclos das suas instruções; as tramas da UART ao baud que os seus registos dão; uma função na PL ciclo a ciclo a FCLK0, as transferências AXI dos seus registos sem tempo',
  "the ARM instructions, the caches and the DDR, interrupts, the UART's receiver, the PS's other peripherals (an access to one stops the run, said)":
    'as instruções ARM, as caches e a DDR, as interrupções, o recetor da UART, os outros periféricos do PS (um acesso a um deles para a execução, dito)',
};

// the warnings of a program that uses what its engine leaves out, each said once a run after its device's name
const USES = {
  // core/bench-sim-avr-omits.js
  "the SPI as a peripheral (SPCR's MSTR 0) is not simulated: it answers no master": 'o SPI como periférico (MSTR de SPCR a 0) não é simulado: não responde a nenhum mestre',
  'the TWI (I²C) as a peripheral (its address in TWAR) is not simulated: it answers no master': 'o TWI (I²C) como periférico (o seu endereço em TWAR) não é simulado: não responde a nenhum mestre',
  "the analog comparator is not simulated: its output (ACSR's ACO) stays 0, with no interrupt": 'o comparador analógico não é simulado: a sua saída (ACO de ACSR) fica a 0, sem interrupção',
  "timer 2's own crystal (ASSR's AS2) is not simulated: the timer goes on with the CPU's clock": 'o cristal próprio do temporizador 2 (AS2 de ASSR) não é simulado: o temporizador continua com o relógio da CPU',
  // core/bench-sim-rp2040-omits.js
  'the second core is not simulated: a program that starts it (_thread, multicore_launch_core1) waits for it for ever': 'o segundo núcleo não é simulado: um programa que o arranca (_thread, multicore_launch_core1) espera por ele para sempre',
  'the USB port of a C program is not simulated: no computer is connected to it': 'a porta USB de um programa em C não é simulada: não há nenhum computador ligado a ela',
  // packages/silinx-pic24/src/pic16/omits.js, ports.js, usart.js
  "the A/D converter (ADCON0's ADON) is not emulated: a conversion never ends": 'o conversor A/D (ADON de ADCON0) não é emulado: uma conversão nunca acaba',
  'the CCP1 module (CCP1CON) is not emulated: no capture, compare or PWM': 'o módulo CCP1 (CCP1CON) não é emulado: sem captura, comparação nem PWM',
  'the CCP2 module (CCP2CON) is not emulated: no capture, compare or PWM': 'o módulo CCP2 (CCP2CON) não é emulado: sem captura, comparação nem PWM',
  "the MSSP (SSPCON's SSPEN; SPI, I²C) is not emulated: it sends and receives nothing": 'o MSSP (SSPEN de SSPCON; SPI, I²C) não é emulado: não envia nem recebe nada',
  "the data EEPROM and the program memory's access (EECON1's RD and WR) are not emulated: nothing is read or written": 'a EEPROM de dados e o acesso à memória de programa (RD e WR de EECON1) não são emulados: nada é lido nem escrito',
  "the comparators (CMCON's CM) are not emulated: their outputs stay 0": 'os comparadores (CM de CMCON) não são emulados: as suas saídas ficam a 0',
  "the comparators' voltage reference (CVRCON's CVREN) is not emulated": 'a referência de tensão dos comparadores (CVREN de CVRCON) não é emulada',
  "the Parallel Slave Port (TRISE's PSPMODE) is not emulated: PORTD and PORTE stay ports": 'o Parallel Slave Port (PSPMODE de TRISE) não é emulado: PORTD e PORTE continuam portos',
  "the USART's synchronous modes (TXSTA's SYNC) are not emulated: RC6 and RC7 stay ports": 'os modos síncronos da USART (SYNC de TXSTA) não são emulados: RC6 e RC7 continuam portos',
  "Timer1's own crystal (T1CON's T1OSCEN) is not emulated: its clock is RC1's level, given from outside": 'o cristal próprio do Timer1 (T1OSCEN de T1CON) não é emulado: o seu relógio é o nível de RC1, dado de fora',
  // packages/silinx-msp430/src/system.js
  'the CRC module (CRCDI, CRCINIRES) is not emulated: no checksum is computed': 'o módulo CRC (CRCDI, CRCINIRES) não é emulado: nenhuma soma de verificação é calculada',
  "LPM3.5 and LPM4.5 (PMMCTL0's PMMREGOFF) are not emulated: the device goes into LPM3 or LPM4": 'LPM3.5 e LPM4.5 (PMMREGOFF de PMMCTL0) não são emulados: o dispositivo entra em LPM3 ou LPM4',
};
const ASKS = { authentication: 'autenticação', 'a session kept': 'uma sessão guardada', 'a last will': 'uma última vontade (last will)' };

export const FIDELITY_PT = {
  ...NOTES,
  // Part Info's section
  Simulation: 'Simulação', Modelled: 'Modelado', Approximate: 'Aproximado', 'Not simulated': 'Não simulado',
  'Compiled engine': 'Motor compilado', 'Event-driven engine': 'Motor por eventos', 'Its processing system (PS)': 'O seu sistema de processamento (PS)', 'The board': 'A placa',
  'MicroPython, its firmware not read (behavioural)': 'MicroPython, o seu firmware não lido (comportamental)',
};

export const FIDELITY_PT_PATTERNS = [
  // (a run's line: core/bench-fidelity.js)
  [/^([^:]+): not simulated: ([\s\S]+)\.$/, (m, ids, texts) => `${ids}: não simulado: ${texts.split(' · ').map(t).join(' · ')}.`],
  // (a PIC's say where, its PC)
  [new RegExp(`^([A-Za-z]\\w*): (${Object.keys(USES).map(escRegExp).join('|')})( \\(PC 0x[0-9a-f]+\\))?$`), (m, id, text, pc) => `${id}: ${USES[text]}${pc ?? ''}`],
  [/^([A-Za-z]\w*): SPI(\d) as a peripheral \(SSPCR1's MS\) is not simulated: it answers no master$/, '$1: o SPI$2 como periférico (MS de SSPCR1) não é simulado: não responde a nenhum mestre'],
  [/^([A-Za-z]\w*): I2C(\d) as a peripheral \(IC_CON's MASTER_MODE and IC_SLAVE_DISABLE\) is not simulated: it answers no master$/, '$1: o I2C$2 como periférico (MASTER_MODE e IC_SLAVE_DISABLE de IC_CON) não é simulado: não responde a nenhum mestre'],
  // (packages/silinx-pic24's spi.js and i2c.js)
  [/^([A-Za-z]\w*): (SPI\d): the slave mode \(SPIxCON1L's MSTEN 0\) is not emulated: it shifts nothing( \(PC 0x[0-9a-f]+\))?$/, (m, id, p, pc) => `${id}: ${p}: o modo periférico (MSTEN de SPIxCON1L a 0) não é emulado: não desloca nada${pc ?? ''}`],
  [/^([A-Za-z]\w*): (I2C\d): the slave mode \(its address in I2CxADD\) is not emulated: it answers no master( \(PC 0x[0-9a-f]+\))?$/, (m, id, p, pc) => `${id}: ${p}: o modo periférico (o seu endereço em I2CxADD) não é emulado: não responde a nenhum mestre${pc ?? ''}`],
  // (core/bench-mqtt.js: what a client asks the broker for)
  [/^([A-Za-z]\w*): MQTT: (\S+) asks for (.+), which the broker does not simulate: done without it$/, (m, id, c, x) => `${id}: MQTT: ${c} pede ${ASKS[x] ?? x}, que o broker não simula: feito sem isso`],
  // (core/bench-run.js: a second clock of the board)
  [/^([A-Za-z]\w*): its clock (\S+) is not simulated, it stays 0: a run drives one clock of the board(?:, (\S+))?$/, (m, id, p, main) => `${id}: o seu relógio ${p} não é simulado, fica a 0: uma execução gera um só relógio da placa${main ? `, ${main}` : ''}`],
];
