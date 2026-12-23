// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Portuguese of the devices' fidelity notes (#5499): what each engine models, approximates and leaves out (the
// …_FIDELITY lists beside the engines, core/bench-kinds.js), as Part Info shows them and the console says them when a
// bench runs (core/bench-fidelity.js), and the warnings of a program that uses what its engine leaves out; and all that
// the Cortex-M's, the PIC's and the MSP430's engines say of a program (#9830). Loaded after start-up (web/js/i18n.js
// lateDictionaries). test/i18n-fidelity.test.js and test/i18n-engine-warnings.test.js read the English from the code: a
// new note or warning with no Portuguese here fails.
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
  'its HDMI ports, its audio codec, its analog inputs, Ethernet, USB host, the microSD card, the DDR memory and the QSPI flash':
    'as suas portas HDMI, o seu codec de áudio, as suas entradas analógicas, a Ethernet, o USB anfitrião, o cartão microSD, a memória DDR e a flash QSPI',
  "its two RGB LEDs and its two buttons on the programmable logic, and its Pmods' and headers' pins as Silinx has them":
    'os seus dois LEDs RGB e os seus dois botões na lógica programável, e os pinos dos seus Pmods e conectores como o Silinx os tem',
  'its unloaded header J1, its analog inputs, Ethernet, USB host, the microSD card and the DDR memory':
    'o seu conector J1 por montar, as suas entradas analógicas, a Ethernet, o USB anfitrião, o cartão microSD e a memória DDR',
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
  "the ATmega328P at 16 MHz, instruction by instruction: its GPIO ports, timers 0, 1 and 2 (timer 1's input capture), sleep modes, watchdog (its interrupt, its reset), USART, SPI, TWI, ADC and EEPROM; MCUSR and the watchdog as its bootloader (ATmegaBOOT) leaves them, as the reset made them: a watchdog reset is followed by others, its program not started again until its power is cut":
    'o ATmega328P a 16 MHz, instrução a instrução: os seus portos GPIO, os temporizadores 0, 1 e 2 (a captura de entrada do temporizador 1), os modos de suspensão, o watchdog (a sua interrupção, o seu reset), a USART, o SPI, o TWI, o ADC e a EEPROM; MCUSR e o watchdog como o seu bootloader (ATmegaBOOT) os deixa, tal como o reset os pôs: a um reset do watchdog seguem-se outros, e o seu programa só volta a começar depois de se lhe cortar a alimentação',
  "the ATmega328P at 8 MHz, instruction by instruction: its GPIO ports, timers 0, 1 and 2 (timer 1's input capture), sleep modes, watchdog (its interrupt, its reset), USART, SPI, TWI, ADC and EEPROM; MCUSR and the watchdog as its bootloader (ATmegaBOOT) leaves them, as the reset made them: a watchdog reset is followed by others, its program not started again until its power is cut":
    'o ATmega328P a 8 MHz, instrução a instrução: os seus portos GPIO, os temporizadores 0, 1 e 2 (a captura de entrada do temporizador 1), os modos de suspensão, o watchdog (a sua interrupção, o seu reset), a USART, o SPI, o TWI, o ADC e a EEPROM; MCUSR e o watchdog como o seu bootloader (ATmegaBOOT) os deixa, tal como o reset os pôs: a um reset do watchdog seguem-se outros, e o seu programa só volta a começar depois de se lhe cortar a alimentação',
  "the USART's, SPI's and TWI's pins as their waveforms at the program's settings; the ADC's inputs at their circuit's voltages, else A0..A5 at 0 V or VCC, their pins' levels, A6 and A7 at 0 V; a USART, SPI or TWI byte begun before a deep sleep, whole on its pins":
    'os pinos da USART, do SPI e do TWI como as suas formas de onda com a configuração do programa; as entradas do ADC às tensões do seu circuito, senão A0..A5 a 0 V ou VCC, os níveis dos seus pinos, e A6 e A7 a 0 V; um byte da USART, do SPI ou do TWI começado antes de uma suspensão profunda, inteiro nos seus pinos',
  "the ATmega32U4 at 16 MHz, instruction by instruction: its GPIO ports, timers 0, 1 and 3 (the input capture of timer 1 on D4 and of timer 3 on D13), its fast timer 4 with its PLL, dead times and fault input, sleep modes, watchdog (its interrupt, its reset), USART, SPI, TWI, ADC (its 12 channels and their differences, with their gain), EEPROM and USB (its endpoints, their banks, its interrupts): the computer reads its descriptors and opens its serial port; MCUSR and the watchdog as its bootloader (Caterina) leaves them, both 0":
    'o ATmega32U4 a 16 MHz, instrução a instrução: os seus portos GPIO, os temporizadores 0, 1 e 3 (a captura de entrada do temporizador 1 em D4 e a do temporizador 3 em D13), o seu temporizador rápido 4 com a sua PLL, os seus tempos mortos e a sua entrada de falha, os modos de suspensão, o watchdog (a sua interrupção, o seu reset), a USART, o SPI, o TWI, o ADC (os seus 12 canais e as diferenças entre eles, com o seu ganho), a EEPROM e o USB (os seus endpoints, os bancos deles, as suas interrupções): o computador lê os seus descritores e abre a sua porta série; MCUSR e o watchdog como o seu bootloader (Caterina) os deixa, ambos a 0',
  "the ATmega32U4 at 16 MHz, instruction by instruction: its GPIO ports, timers 0, 1 and 3 (the input capture of timer 1 on D4), its fast timer 4 with its PLL, dead times and fault input, sleep modes, watchdog (its interrupt, its reset), USART, SPI, TWI, ADC (its 9 channels on the board's pins and their differences, with their gain), EEPROM and USB (its endpoints, their banks, its interrupts): the computer reads its descriptors and opens its serial port; MCUSR and the watchdog as its bootloader (Caterina) leaves them, both 0":
    'o ATmega32U4 a 16 MHz, instrução a instrução: os seus portos GPIO, os temporizadores 0, 1 e 3 (a captura de entrada do temporizador 1 em D4), o seu temporizador rápido 4 com a sua PLL, os seus tempos mortos e a sua entrada de falha, os modos de suspensão, o watchdog (a sua interrupção, o seu reset), a USART, o SPI, o TWI, o ADC (os seus 9 canais nos pinos da placa e as diferenças entre eles, com o seu ganho), a EEPROM e o USB (os seus endpoints, os bancos deles, as suas interrupções): o computador lê os seus descritores e abre a sua porta série; MCUSR e o watchdog como o seu bootloader (Caterina) os deixa, ambos a 0',
  "the ATmega32U4 at 8 MHz, instruction by instruction: its GPIO ports, timers 0, 1 and 3 (the input capture of timer 1 on D4), its fast timer 4 with its PLL, dead times and fault input, sleep modes, watchdog (its interrupt, its reset), USART, SPI, TWI, ADC (its 9 channels on the board's pins and their differences, with their gain), EEPROM and USB (its endpoints, their banks, its interrupts): the computer reads its descriptors and opens its serial port; MCUSR and the watchdog as its bootloader (Caterina) leaves them, both 0":
    'o ATmega32U4 a 8 MHz, instrução a instrução: os seus portos GPIO, os temporizadores 0, 1 e 3 (a captura de entrada do temporizador 1 em D4), o seu temporizador rápido 4 com a sua PLL, os seus tempos mortos e a sua entrada de falha, os modos de suspensão, o watchdog (a sua interrupção, o seu reset), a USART, o SPI, o TWI, o ADC (os seus 9 canais nos pinos da placa e as diferenças entre eles, com o seu ganho), a EEPROM e o USB (os seus endpoints, os bancos deles, as suas interrupções): o computador lê os seus descritores e abre a sua porta série; MCUSR e o watchdog como o seu bootloader (Caterina) os deixa, ambos a 0',
  "the USART's, SPI's and TWI's pins as their waveforms at the program's settings; the ADC's inputs at their circuit's voltages, else 0 V or VCC, their pins' levels; a USART, SPI or TWI byte begun before a deep sleep, whole on its pins; the USB's packets at their length's time, its computer there from the start with the serial port open":
    'os pinos da USART, do SPI e do TWI como as suas formas de onda com a configuração do programa; as entradas do ADC às tensões do seu circuito, senão 0 V ou VCC, os níveis dos seus pinos; um byte da USART, do SPI ou do TWI começado antes de uma suspensão profunda, inteiro nos seus pinos; os pacotes do USB no tempo do seu comprimento, o seu computador presente desde o início com a porta série aberta',
  "SPI and TWI as a peripheral (master only); the rest of the board's bootloader (its registers, its stack, its uploads); the analog comparator, timer 4's fault from it too; the USB's suspend and resume, its isochronous endpoints, a keyboard's or a mouse's reports (nothing reads them); its TX and RX LEDs; JTAG":
    'o SPI e o TWI como periférico (só como mestre); o resto do bootloader da placa (os seus registos, a sua pilha, os seus carregamentos); o comparador analógico, e a falha do temporizador 4 por ele; a suspensão e a retoma do USB, os seus endpoints de débito constante, os relatórios de um teclado ou de um rato (nada os lê); os seus LEDs TX e RX; o JTAG',
  "SPI and TWI as a peripheral (master only); the rest of the board's bootloader (its registers, its stack, its uploads); the analog comparator, timer 4's fault from it too; the USB's suspend and resume, its isochronous endpoints, a keyboard's or a mouse's reports (nothing reads them); its TX LED; JTAG":
    'o SPI e o TWI como periférico (só como mestre); o resto do bootloader da placa (os seus registos, a sua pilha, os seus carregamentos); o comparador analógico, e a falha do temporizador 4 por ele; a suspensão e a retoma do USB, os seus endpoints de débito constante, os relatórios de um teclado ou de um rato (nada os lê); o seu LED TX; o JTAG',
  "the ATmega2560 at 16 MHz, instruction by instruction, its 256 KB of flash and its 22-bit program counter: its GPIO ports, timers 0 to 5 (the input capture of timer 4 on D49 and of timer 5 on D48), sleep modes, watchdog (its interrupt, its reset), its four USARTs, SPI, TWI, ADC (its 16 channels and their differences, with their gain) and EEPROM; MCUSR and the watchdog as its bootloader leaves them, both 0; the board's pull-ups on SDA and SCL":
    'o ATmega2560 a 16 MHz, instrução a instrução, os seus 256 KB de flash e o seu contador de programa de 22 bits: os seus portos GPIO, os temporizadores 0 a 5 (a captura de entrada do temporizador 4 em D49 e a do temporizador 5 em D48), os modos de suspensão, o watchdog (a sua interrupção, o seu reset), as suas quatro USARTs, o SPI, o TWI, o ADC (os seus 16 canais e as diferenças entre eles, com o seu ganho) e a EEPROM; MCUSR e o watchdog como o seu bootloader os deixa, ambos a 0; os pull-ups da placa em SDA e SCL',
  "the USARTs', SPI's and TWI's pins as their waveforms at the program's settings; the ADC's inputs at their circuit's voltages, else A0..A15 at 0 V or VCC, their pins' levels; a USART, SPI or TWI byte begun before a deep sleep, whole on its pins":
    'os pinos das USARTs, do SPI e do TWI como as suas formas de onda com a configuração do programa; as entradas do ADC às tensões do seu circuito, senão A0..A15 a 0 V ou VCC, os níveis dos seus pinos; um byte de uma USART, do SPI ou do TWI começado antes de uma suspensão profunda, inteiro nos seus pinos',
  "SPI and TWI as a peripheral (master only); the rest of the board's bootloader (its registers, its stack, its uploads); the analog comparator; timer 2's own crystal; the external memory interface; JTAG":
    'o SPI e o TWI como periférico (só como mestre); o resto do bootloader da placa (os seus registos, a sua pilha, os seus carregamentos); o comparador analógico; o cristal próprio do temporizador 2; a interface de memória externa; o JTAG',
  // a Pico's: MicroPython, CircuitPython, C
  "the RP2040's core 0 at 125 MHz, instruction by instruction, running MicroPython's own firmware (v1.24.1) and its bootrom: GPIO, PWM, PIO, timers, UARTs, SPI and I²C masters (machine.SPI, machine.I2C), the USB serial port of its REPL":
    'o núcleo 0 do RP2040 a 125 MHz, instrução a instrução, a correr o próprio firmware do MicroPython (v1.24.1) e a sua bootrom: GPIO, PWM, PIO, temporizadores, UARTs, mestres SPI e I²C (machine.SPI, machine.I2C), a porta série USB da sua REPL',
  "a UART's pins as its frames' bits at the program's baud; its TX FIFO as one that never fills; an ADC input at its circuit's voltage, else its pin's level, 0 V or 3.3 V; its file system, with its folder's other files (its modules, its data), as a LittleFS in its RAM; a debugged program with a hook on each line, each some µs more":
    'os pinos de uma UART como os bits das suas tramas ao baud do programa; o seu FIFO de TX como um que nunca enche; uma entrada do ADC à tensão do seu circuito, senão ao nível do seu pino, 0 V ou 3,3 V; o seu sistema de ficheiros, com os outros ficheiros da sua pasta (os seus módulos, os seus dados), como um LittleFS na sua RAM; um programa em depuração com um gancho em cada linha, mais alguns µs em cada uma',
  "the second core (_thread), SPI's and I²C's peripheral modes (rp2040js: masters only), I²C's clock stretching, the flash's file system kept between runs":
    'o segundo núcleo (_thread), os modos periférico do SPI e do I²C (rp2040js: só mestres), o prolongamento do relógio (clock stretching) do I²C, o sistema de ficheiros da flash guardado entre execuções',
  "the RP2040's core 0 at 125 MHz, instruction by instruction, running CircuitPython's own firmware (11.0.1) and its bootrom: GPIO (digitalio), PWM (pwmio), timers (time), UARTs (busio.UART), SPI and I²C masters (busio.SPI, busio.I2C), the USB serial port of its console and REPL, its CIRCUITPY drive with code.py":
    'o núcleo 0 do RP2040 a 125 MHz, instrução a instrução, a correr o próprio firmware do CircuitPython (11.0.1) e a sua bootrom: GPIO (digitalio), PWM (pwmio), temporizadores (time), UARTs (busio.UART), mestres SPI e I²C (busio.SPI, busio.I2C), a porta série USB da sua consola e REPL, a sua unidade CIRCUITPY com code.py',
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
  "the RP2350's core 0, its Cortex-M33 at 150 MHz, instruction by instruction (silinx-cortexm), running CircuitPython's own firmware (11.0.1): GPIO (digitalio), timers (time), UARTs (busio.UART), SPI and I²C masters (busio.SPI, busio.I2C) as their pins' waveforms and the DMA that moves a long transfer, PWM (pwmio) on its pins and its audio (audiopwmio, by the DMA's pacing timers), the ADC (analogio, analogbufio) and its temperature sensor, the USB serial port of its console and REPL, its CIRCUITPY drive with code.py":
    'o núcleo 0 do RP2350, o seu Cortex-M33 a 150 MHz, instrução a instrução (silinx-cortexm), a correr o próprio firmware do CircuitPython (11.0.1): GPIO (digitalio), temporizadores (time), UARTs (busio.UART), mestres SPI e I²C (busio.SPI, busio.I2C) como as formas de onda dos seus pinos e o DMA que move uma transferência longa, PWM (pwmio) nos seus pinos e o seu áudio (audiopwmio, pelos temporizadores de cadência do DMA), o ADC (analogio, analogbufio) e o seu sensor de temperatura, a porta série USB da sua consola e REPL, a sua unidade CIRCUITPY com code.py',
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
  // a XIAO ESP32C3's own parts (#10123)
  "its pads D0 to D10, by their GPIO's number; in MicroPython by their name on the board too, with its default pins for this board":
    'os seus contactos D0 a D10, pelo número do seu GPIO; em MicroPython também pelo seu nome na placa, com os pinos predefinidos do MicroPython para esta placa',
  "its BOOT and RESET buttons, its charge LED, its battery's charger and pads, the JTAG pads under it and its antenna":
    'os seus botões BOOT e RESET, o seu LED de carga, o carregador e os contactos da sua bateria, os contactos JTAG por baixo dela e a sua antena',
  // the ESP32 DevKit V1's (#10123)
  "its pins by their GPIO's number (D23 is GPIO23, VP GPIO36, RX2 GPIO16), its LED (GPIO2, on at 1), and MicroPython's generic build for its chip":
    'os seus pinos pelo número do seu GPIO (D23 é o GPIO23, VP o GPIO36, RX2 o GPIO16), o seu LED (GPIO2, aceso a 1), e a versão genérica do MicroPython para o seu chip',
  "its size and its parts' places, measured on a photograph of one board; its rows are 25.4 mm apart, some copies' 22.86 mm":
    'o seu tamanho e os lugares das suas partes, medidos numa fotografia de uma placa; as suas filas estão a 25,4 mm uma da outra, as de algumas cópias a 22,86 mm',
  "its EN and BOOT buttons and its EN pin, its pull-ups on GPIO5 and TX0 and its pull-down on GPIO2, its power LED and its antenna":
    'os seus botões EN e BOOT e o seu pino EN, as suas resistências de pull-up em GPIO5 e TX0 e a de pull-down em GPIO2, o seu LED de alimentação e a sua antena',
  // the ESP32-C3 SuperMini's (#10123)
  "its pads by their GPIO's number, its LED (GPIO8, on at 0), and MicroPython's generic build for its chip, its console on GPIO21 and GPIO20 too":
    'os seus contactos pelo número do seu GPIO, o seu LED (GPIO8, aceso a 0), e a versão genérica do MicroPython para o seu chip, a sua consola também em GPIO21 e GPIO20',
  "its BOOT and RST buttons, its pull-ups on GPIO2, GPIO8 and GPIO9, its power LED and its antenna":
    'os seus botões BOOT e RST, as suas resistências de pull-up em GPIO2, GPIO8 e GPIO9, o seu LED de alimentação e a sua antena',
  // the Arduino Nano ESP32's (#10123)
  "its pins by their GPIO's number or by their name on the board (Pin('D2'), Pin('A0')), its LED on D13 (GPIO48, on at 1), and MicroPython's default pins for this board":
    "os seus pinos pelo número do seu GPIO ou pelo seu nome na placa (Pin('D2'), Pin('A0')), o seu LED no D13 (GPIO48, aceso a 1), e os pinos predefinidos do MicroPython para esta placa",
  "its RGB LED (GPIO46, GPIO0, GPIO45), its reset button and RST pin, VIN, its flash and PSRAM, its antenna and the test points under it":
    'o seu LED RGB (GPIO46, GPIO0, GPIO45), o seu botão de reset e o pino RST, VIN, as suas memórias flash e PSRAM, a sua antena e os pontos de teste por baixo dela',
  // (the Nano 33 BLE Rev2, #10124)
  "an Arduino Nano 33 BLE Rev2 in MicroPython, behavioural: MicroPython's WebAssembly port runs the program with Silinx's machine, its nrf port's (Pin, UART(0), Timer(1) to Timer(4), four PWM devices, the 8-bit ADC, SPI, I2C), and time; each line of Python 1 µs, a sleep its time":
    "um Arduino Nano 33 BLE Rev2 em MicroPython, comportamental: a versão WebAssembly do MicroPython corre o programa com o machine do Silinx, o da versão nrf (Pin, UART(0), Timer(1) a Timer(4), quatro dispositivos de PWM, o ADC de 8 bits, SPI, I2C), e time; cada linha de Python 1 µs, um sleep o seu tempo",
  "the timing of the program (a line's time, not the nRF52840's), a UART's, a PWM's, SPI's and I²C's pins as their waveforms at the program's rates, a Timer's callback between two lines of the program, its console its USB's":
    "a temporização do programa (o tempo de uma linha, não o do nRF52840), os pinos de uma UART, de um PWM, do SPI e do I²C como as suas formas de onda aos ritmos do programa, a chamada de um Timer entre duas linhas do programa, a sua consola a do seu USB",
  "its radio (Bluetooth), interrupts (Pin.irq), its temperature and battery readings, RTCounter, sleep, the real firmware (its Cortex-M4 not run), Arduino sketches and C":
    "o seu rádio (Bluetooth), interrupções (Pin.irq), as suas leituras de temperatura e de bateria, RTCounter, os modos de repouso, o firmware real (o seu Cortex-M4 não corre), sketches do Arduino e C",
  "its pins by the names on the board (Pin('D2'), Pin('A0')) and its LED on D13 (on at 1), its 5V pin not connected, as it is made":
    "os seus pinos pelos nomes na placa (Pin('D2'), Pin('A0')) e o seu LED no D13 (aceso a 1), o seu pino 5V não ligado, tal como é feita",
  "its motion sensors (BMI270, BMM150), its RGB LED, its reset button and RST pins, AREF, VIN and its VUSB pads":
    "os seus sensores de movimento (BMI270, BMM150), o seu LED RGB, o seu botão de reset e os pinos RST, AREF, VIN e os seus contactos VUSB",
  "an ESP8266 in MicroPython, behavioural: MicroPython's WebAssembly port runs the program with Silinx's machine, its esp8266 port's (Pin, UART, Timer, one PWM frequency for all pins, ADC(0), SPI(1), I2C in software), and time; each line of Python 1 µs, a sleep its time":
    'um ESP8266 em MicroPython, comportamental: a versão WebAssembly do MicroPython corre o programa com o machine do Silinx, o da versão esp8266 (Pin, UART, Timer, uma só frequência de PWM para todos os pinos, ADC(0), SPI(1), I2C por software), e time; cada linha de Python 1 µs, um sleep o seu tempo',
  "the timing of the program (a line's time, not the chip's, at 80 or 160 MHz alike), a UART's, a PWM's, SPI's and I²C's pins as their waveforms at the program's rates, its console on no pin (the board's is on TX and RX)":
    'o tempo do programa (o de uma linha, não o do chip, igual a 80 ou 160 MHz), os pinos de uma UART, de um PWM, do SPI e do I²C como as suas formas de onda aos ritmos do programa, a sua consola em nenhum pino (a da placa está em TX e RX)',
  "interrupts (Pin.irq), its watchdog's reset of a program that never waits, deep sleep, its memory's limit, how it starts by GPIO0, GPIO2 and GPIO15 (Check says of a circuit that holds one at the wrong level), Wi-Fi but through the bench's network cables, the real firmware":
    'interrupções (Pin.irq), a reinicialização pelo watchdog de um programa que nunca espera, o deep sleep, o limite da sua memória, como arranca segundo GPIO0, GPIO2 e GPIO15 (Verificar avisa de um circuito que prende um no nível errado), Wi-Fi exceto pelos cabos de rede da bancada, o firmware real',
  "its pins by their GPIO's number, its LED (GPIO2, on at 0) and its analog input A0, 0 to 3.2 V":
    'os seus pinos pelo número do seu GPIO, o seu LED (GPIO2, aceso a 0) e a sua entrada analógica A0, 0 a 3,2 V',
  "its RST button and pin, its I²C connector and its antenna":
    'o seu botão e pino RST, o seu conector I²C e a sua antena',
  "its pins by their GPIO's number (D1 is GPIO5), its module's LED (GPIO2, on at 0) and its analog input A0, 0 to 3.2 V":
    'os seus pinos pelo número do seu GPIO (D1 é o GPIO5), o LED do seu módulo (GPIO2, aceso a 0) e a sua entrada analógica A0, 0 a 3,2 V',
  "its second LED (GPIO16), its RST and FLASH buttons, its RST and EN pins, its flash's pins (SD0 to SD3, CMD, CLK) and its antenna":
    'o seu segundo LED (GPIO16), os seus botões RST e FLASH, os seus pinos RST e EN, os pinos da sua memória flash (SD0 a SD3, CMD, CLK) e a sua antena',
  "its pads D0 to D10, by their GPIO's number or by their name on the board, its LED (GPIO21, on at 0), and MicroPython's default pins for this board":
    'os seus contactos D0 a D10, pelo número do seu GPIO ou pelo seu nome na placa, o seu LED (GPIO21, aceso a 0), e os pinos predefinidos do MicroPython para esta placa',
  "its BOOT and RESET buttons, its charge LED, its battery's charger and pads, the pads under it, its antenna, its PSRAM and its expansion connector (the Sense board's camera, microphone and microSD card)":
    'os seus botões BOOT e RESET, o seu LED de carga, o carregador e os contactos da sua bateria, os contactos por baixo dela, a sua antena, a sua PSRAM e o seu conector de expansão (a câmara, o microfone e o cartão microSD da placa Sense)',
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
  "the timer groups' timers, the LED PWM, SPI, I²C, the ADC, RMT, the DMA, the chip's own USB serial port (USB Serial/JTAG), Wi-Fi and Bluetooth: each said when a program uses it (its registers read 0)":
    'os temporizadores dos grupos, o PWM dos LEDs, o SPI, o I²C, o ADC, o RMT, o DMA, a porta série USB do próprio chip (USB Serial/JTAG), o Wi-Fi e o Bluetooth: cada um dito quando um programa o usa (os seus registos leem 0)',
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
  "the PIC16F877A instruction by instruction at Fosc / 4: its ports, Timer0, Timer1 and Timer2, the CCP modules' PWM, the USART's asynchronous mode, the A/D converter, the MSSP as an I²C master, the data EEPROM, interrupts, Sleep, resets and configuration word, from its data sheet (DS39582C), not yet checked against MPLAB X's simulator":
    'o PIC16F877A instrução a instrução a Fosc / 4: os seus portos, Timer0, Timer1 e Timer2, o PWM dos módulos CCP, o modo assíncrono da USART, o conversor A/D, o MSSP como mestre I²C, a EEPROM de dados, as interrupções, o Sleep, os resets e a palavra de configuração, pela sua folha de dados (DS39582C), ainda não comparados com o simulador do MPLAB X',
  "the watchdog's time-out, its typical 18 ms (7 to 33 ms on a real device)": 'o tempo do watchdog, os seus 18 ms típicos (7 a 33 ms num dispositivo real)',
  "a bit the USART receives, read once at its middle, not by three samples' majority": 'um bit que a USART recebe, lido uma vez a meio, não pela maioria de três amostras',
  "what is unknown after a power-on (the RAM, the ports' latches), 0": 'o que é desconhecido depois de ligar a alimentação (a RAM, os registos de saída dos portos), 0',
  "the A/D converter, ideal, its own clock at its typical 4 us; a conversion too soon after its channel was selected said, its result the pin's voltage":
    'o conversor A/D, ideal, o seu relógio próprio nos seus 4 us típicos; uma conversão cedo demais depois de escolhido o seu canal é dita, o seu resultado a tensão do pino',
  'an EEPROM write, its typical 4 ms': 'uma escrita na EEPROM, os seus 4 ms típicos',
  "the CCP modules' capture and compare modes, the MSSP's other modes (SPI, an I²C slave), the program memory's access, the comparators and their reference, the Parallel Slave Port, the USART's synchronous modes":
    'os modos de captura e de comparação dos módulos CCP, os outros modos do MSSP (SPI, um periférico I²C), o acesso à memória de programa, os comparadores e a sua referência, o Parallel Slave Port, os modos síncronos da USART',
  "the MCLR pin, Timer1's own crystal, the pins' voltages and currents": 'o pino MCLR, o cristal próprio do Timer1, as tensões e as correntes dos pinos',
  // a PICDEM 2 Plus
  "the PICDEM 2 Plus around it, the board of 2002, from its user's guide (DS51275B): the LEDs on RB0 to RB3, S2 and S3 with their pull-ups, S1 a reset, the 16x2 LCD on RD0 to RD3 and RA1 to RA3, the 4 MHz oscillator, Timer1's 32.768 kHz crystal, the potentiometer on RA0, the buzzer on RC2 as its frequency, the 24LC256 and the TC74 on RC3 and RC4":
    "a PICDEM 2 Plus à sua volta, a placa de 2002, do seu guia de utilizador (DS51275B): os LEDs em RB0 a RB3, S2 e S3 com os seus pull-ups, S1 um reset, o LCD 16x2 em RD0 a RD3 e RA1 a RA3, o oscilador de 4 MHz, o cristal de 32,768 kHz do Timer1, o potenciómetro em RA0, o buzzer em RC2 como a sua frequência, a 24LC256 e o TC74 em RC3 e RC4",
  "a button, with no bounce; the LCD, ready at once; the TC74, a temperature always ready; the 24LC256, a write in 5 ms":
    "um botão, sem ressaltos; o LCD, pronto de imediato; o TC74, com uma temperatura sempre pronta; a 24LC256, uma escrita em 5 ms",
  "S1 held (a press is one reset), the jumpers (all fitted but J7), the pins' voltages and currents":
    "S1 mantido premido (premir é um reset), os jumpers (todos colocados menos o J7), as tensões e as correntes dos pinos",
  // a PICDEM 4 and its PIC16F628A (#10068)
  ...Object.fromEntries(['PIC16F627A', 'PIC16F628A', 'PIC16F648A'].map((chip) => [`the ${chip} instruction by instruction at Fosc / 4: its ports, Timer0, Timer1 and Timer2, CCP1's PWM, the USART's asynchronous mode, the comparators and their reference, the data EEPROM, the internal oscillator at 4 MHz and 48 kHz, interrupts, Sleep, resets and configuration word, from its data sheet (DS40044G), not yet checked against MPLAB X's simulator`,
    `o ${chip} instrução a instrução a Fosc / 4: os seus portos, o Timer0, o Timer1 e o Timer2, o PWM do CCP1, o modo assíncrono da USART, os comparadores e a sua referência, a EEPROM de dados, o oscilador interno a 4 MHz e a 48 kHz, as interrupções, o Sleep, os resets e a palavra de configuração, da sua folha de dados (DS40044G), ainda não comparado com o simulador do MPLAB X`])),
  ...Object.fromEntries([['PIC12F675', 'the A/D converter, ', 'o conversor A/D, '], ['PIC12F629', '', '']].map(([chip, ad, da]) => [`the ${chip} instruction by instruction at Fosc / 4: its port GPIO, its pull-ups and its interrupt on change, Timer0, Timer1 and its gate, ${ad}the comparator and its reference, the data EEPROM, the internal oscillator at 4 MHz, interrupts, Sleep, resets and configuration word, from its data sheet (DS41190G), not yet checked against MPLAB X's simulator`,
    `o ${chip} instrução a instrução a Fosc / 4: o seu porto GPIO, os seus pull-ups e a sua interrupção por mudança, o Timer0, o Timer1 e a sua porta (gate), ${da}o comparador e a sua referência, a EEPROM de dados, o oscilador interno a 4 MHz, as interrupções, o Sleep, os resets e a palavra de configuração, da sua folha de dados (DS41190G), ainda não comparado com o simulador do MPLAB X`])),
  ...Object.fromEntries([['PIC16F676', 'the A/D converter, ', 'o conversor A/D, '], ['PIC16F630', '', '']].map(([chip, ad, da]) => [`the ${chip} instruction by instruction at Fosc / 4: its ports PORTA and PORTC, PORTA's pull-ups and its interrupt on change, Timer0, Timer1 and its gate, ${ad}the comparator and its reference, the data EEPROM, the internal oscillator at 4 MHz, interrupts, Sleep, resets and configuration word, from its data sheet (DS40039F), not yet checked against MPLAB X's simulator`,
    `o ${chip} instrução a instrução a Fosc / 4: os seus portos PORTA e PORTC, os pull-ups e a interrupção por mudança do PORTA, o Timer0, o Timer1 e a sua porta (gate), ${da}o comparador e a sua referência, a EEPROM de dados, o oscilador interno a 4 MHz, as interrupções, o Sleep, os resets e a palavra de configuração, da sua folha de dados (DS40039F), ainda não comparado com o simulador do MPLAB X`])),
  "the factory's calibration of the oscillator (OSCCAL), its centre, with no effect on the 4 MHz": 'a calibração de fábrica do oscilador (OSCCAL), o seu centro, sem efeito nos 4 MHz',
  'the clock out on GP4': 'a saída de relógio em GP4',
  'the clock out on RA4': 'a saída de relógio em RA4',
  "the PICDEM 4 around it, from its user's guide (DS51337B), its schematic followed where a table of it differs: the LEDs D9, D11, D13, D8 and D10 on RA0 to RA2, RC4 and RC5, the potentiometers R33, R34 and R15 on RA0 to RA2, S2 on RA3 and S3 on RC0 with their pull-ups, the RC oscillator":
    'a PICDEM 4 à sua volta, do seu guia do utilizador (DS51337B), seguindo o seu esquema onde uma tabela dele difere: os LEDs D9, D11, D13, D8 e D10 em RA0 a RA2, RC4 e RC5, os potenciómetros R33, R34 e R15 em RA0 a RA2, S2 em RA3 e S3 em RC0 com os seus pull-ups, o oscilador RC',
  "the PICDEM 4 around it, from its user's guide (DS51337B), its schematic followed where a table of it differs: the LEDs D9, D11 and D13 and the potentiometers R33, R34 and R15 on GP0 to GP2, S2 on GP3 with its pull-up, the RC oscillator":
    'a PICDEM 4 à sua volta, do seu guia do utilizador (DS51337B), seguindo o seu esquema onde uma tabela dele difere: os LEDs D9, D11 e D13 e os potenciómetros R33, R34 e R15 em GP0 a GP2, S2 em GP3 com o seu pull-up, o oscilador RC',
  "the PIC16F88 instruction by instruction at Fosc / 4: its ports, Timer0, Timer1 and Timer2, CCP1's PWM, the USART's asynchronous mode, the A/D converter, the comparators and their reference, the data EEPROM, the internal oscillator from 31.25 kHz to 8 MHz, interrupts, Sleep, resets and configuration words, from its data sheet (DS30487D), not yet checked against MPLAB X's simulator":
    'o PIC16F88 instrução a instrução a Fosc / 4: os seus portos, o Timer0, o Timer1 e o Timer2, o PWM do CCP1, o modo assíncrono da USART, o conversor A/D, os comparadores e a sua referência, a EEPROM de dados, o oscilador interno de 31,25 kHz a 8 MHz, as interrupções, o Sleep, os resets e as palavras de configuração, da sua folha de dados (DS30487D), ainda não comparado com o simulador do MPLAB X',
  ...Object.fromEntries(['PIC16F819', 'PIC16F818'].map((chip) => [`the ${chip} instruction by instruction at Fosc / 4: its ports, Timer0, Timer1 and Timer2, CCP1's PWM, the A/D converter, the data EEPROM, the internal oscillator from 31.25 kHz to 8 MHz, interrupts, Sleep, resets and configuration word, from its data sheet (DS39598F), not yet checked against MPLAB X's simulator`,
    `o ${chip} instrução a instrução a Fosc / 4: os seus portos, o Timer0, o Timer1 e o Timer2, o PWM do CCP1, o conversor A/D, a EEPROM de dados, o oscilador interno de 31,25 kHz a 8 MHz, as interrupções, o Sleep, os resets e a palavra de configuração, da sua folha de dados (DS39598F), ainda não comparado com o simulador do MPLAB X`])),
  "the PIC16F684 instruction by instruction at Fosc / 4: its ports PORTA and PORTC, PORTA's pull-ups and its interrupt on change, Timer0, Timer1 and its gate, Timer2, the PWM on RC5, the A/D converter, the two comparators and their reference, the data EEPROM, the internal oscillator from 31 kHz to 8 MHz, interrupts, Sleep, resets and configuration word, from its data sheet (DS41202F), not yet checked against MPLAB X's simulator":
    'o PIC16F684 instrução a instrução a Fosc / 4: os seus portos PORTA e PORTC, os pull-ups e a interrupção por mudança do PORTA, o Timer0, o Timer1 e a sua porta (gate), o Timer2, o PWM em RC5, o conversor A/D, os dois comparadores e a sua referência, a EEPROM de dados, o oscilador interno de 31 kHz a 8 MHz, as interrupções, o Sleep, os resets e a palavra de configuração, da sua folha de dados (DS41202F), ainda não comparado com o simulador do MPLAB X',
  "the watchdog's time-out, its clock's typical 31 kHz": 'o tempo do watchdog, os 31 kHz típicos do seu relógio',
  "the PWM's other outputs and its automatic shutdown, the capture and compare modes, the oscillator's tuning (OSCTUNE), the ultra low-power wake-up, comparator C2 in step with Timer1, the two-speed start-up, the fail-safe clock monitor, the clock out on RA4":
    'as outras saídas do PWM e a sua paragem automática, os modos de captura e de comparação, o ajuste do oscilador (OSCTUNE), o despertar de consumo ultrabaixo, o comparador C2 em sincronia com o Timer1, o arranque a duas velocidades, o monitor de falha do relógio, a saída de relógio em RA4',
  "the watchdog's time-out, its typical 16 ms": 'o tempo do watchdog, os seus 16 ms típicos',
  "the SSP (SPI, I²C), CCP1's capture and compare modes, the program memory's access, the oscillator's tuning (OSCTUNE), the clock out on RA6":
    'o SSP (SPI, I²C), os modos de captura e de comparação do CCP1, o acesso à memória de programa, o ajuste do oscilador (OSCTUNE), a saída de relógio em RA6',
  "the watchdog's time-out, its clock's typical 31.25 kHz": 'o tempo do watchdog, os 31,25 kHz típicos do seu relógio',
  "the SSP (SPI, I²C), CCP1's capture and compare modes, the USART's synchronous modes, the program memory's access, the oscillator's tuning (OSCTUNE), Timer1's oscillator as the device's clock, the two-speed start-up, the fail-safe clock monitor, the clock out on RA6":
    'o SSP (SPI, I²C), os modos de captura e de comparação do CCP1, os modos síncronos da USART, o acesso à memória de programa, o ajuste do oscilador (OSCTUNE), o oscilador do Timer1 como relógio do dispositivo, o arranque a duas velocidades, a vigilância do relógio (fail-safe clock monitor), a saída de relógio em RA6',
  'the comparators, ideal and at once; an EEPROM write, its typical 4 ms': 'os comparadores, ideais e imediatos; uma escrita na EEPROM, os seus 4 ms típicos',
  "CCP1's capture and compare modes, the USART's synchronous modes, the reference's voltage on RA2 outside the device, the clock out on RA6":
    'os modos de captura e de comparação do CCP1, os modos síncronos da USART, a tensão da referência em RA2 fora do dispositivo, a saída do relógio em RA6',
  "the PICDEM 4 around it, from its user's guide (DS51337B): the LEDs on RA0 to RA3 and RB4 to RB7, S1, S2 and S3 with their pull-ups, the potentiometers on RA0 to RA3, the RC oscillator, Timer1's 32.768 kHz crystal":
    'a PICDEM 4 à sua volta, do seu guia de utilizador (DS51337B): os LEDs em RA0 a RA3 e RB4 a RB7, S1, S2 e S3 com os seus pull-ups, os potenciómetros em RA0 a RA3, o oscilador RC, o cristal de 32,768 kHz do Timer1',
  'the RC oscillator, 2 MHz; a button, with no bounce': 'o oscilador RC, 2 MHz; um botão, sem ressaltos',
  "the LCD and the RS-232 port, S2 held as MCLR (a press is one reset), one part's load on another of its pin, the pins' voltages and currents":
    'o LCD e a porta RS-232, S2 mantido premido como MCLR (premir é um reset), a carga de uma parte sobre outra do mesmo pino, as tensões e as correntes dos pinos',
  // a PIC32MX360F512L's (#5506)
  "the Explorer 16/32 around it, by its PIC32MX360F512L module's pins (DS61147B): its buttons' pull-ups, the potentiometer (AN5), the temperature sensor (AN4), the 16x2 LCD on its pins, the 25LC256 EEPROM on SPI2":
    'a Explorer 16/32 à sua volta, pelos pinos do seu módulo do PIC32MX360F512L (DS61147B): os pull-ups dos seus botões, o potenciómetro (AN5), o sensor de temperatura (AN4), o LCD 16x2 nos seus pinos, a EEPROM 25LC256 no SPI2',
  "the PIC32MX360F512L instruction by instruction at its system clock (MIPS32 release 2 and MIPS16e): its interrupt controller, ports and change notification, oscillators and PLL, Timer1 to Timer5, UARTs, SPI modules, A/D converter, parallel master port, watchdog, resets, Idle and Sleep, from its data sheet (DS61143H) and the PIC32 family's manual, not yet checked against MPLAB X's simulator":
    'o PIC32MX360F512L instrução a instrução ao seu relógio de sistema (MIPS32 release 2 e MIPS16e): o seu controlador de interrupções, os portos e a sua notificação de mudança, os osciladores e a PLL, Timer1 a Timer5, as UARTs, os módulos SPI, o conversor A/D, a porta paralela como mestre, o watchdog, os resets, Idle e Sleep, da sua folha de dados (DS61143H) e do manual da família PIC32, ainda não comparado com o simulador do MPLAB X',
  "an instruction, one cycle: the flash's wait states, the prefetch cache and the wait for a load's value are not counted":
    'uma instrução, um ciclo: os estados de espera da flash, a cache de prefetch e a espera pelo valor de um load não são contados',
  "an oscillator's start and the PLL's lock, their nominal times; the internal oscillators, with no error":
    'o arranque de um oscilador e a sincronização da PLL, os seus tempos nominais; os osciladores internos, sem erro',
  'the A/D converter, ideal, its input sampled at once':
    'o conversor A/D, ideal, a sua entrada amostrada de imediato',
  "the I²C modules, the input captures, the output compares, the DMA, the comparators and their reference, the real-time clock, the CRC, the flash's programming; the UARTs' infrared and measure of the bauds, the SPI's framed mode, the parallel port as a slave":
    'os módulos I²C, as capturas de entrada, as comparações de saída, o DMA, os comparadores e a sua referência, o relógio de tempo real, o CRC, a programação da flash; os infravermelhos e a medida dos bauds das UARTs, o modo com tramas do SPI, a porta paralela como periférico',
  "the MCLR pin, the JTAG and trace ports, the pins' voltages and currents":
    'o pino MCLR, as portas JTAG e de trace, as tensões e as correntes dos pinos',
  // an Explorer 16/32's PIC24
  "the PIC24FJ1024GB610 instruction by instruction at Fcy (its configuration words' oscillator): its ports, PPS, timers, input capture and output compare, UARTs, A/D converter, PMP, interrupts and watchdog":
    'o PIC24FJ1024GB610 instrução a instrução a Fcy (o oscilador das suas palavras de configuração): os seus portos, o PPS, os temporizadores, a captura de entrada e a comparação de saída, as UARTs, o conversor A/D, o PMP, as interrupções e o watchdog',
  "the Explorer 16/32 around it: its buttons' pull-ups, the potentiometer (AN5), the temperature sensor (AN4), the 16x2 LCD on the PMP, the 25LC256 EEPROM on SPI":
    'a Explorer 16/32 à sua volta: os pull-ups dos seus botões, o potenciómetro (AN5), o sensor de temperatura (AN4), o LCD 16x2 no PMP, a EEPROM 25LC256 no SPI',
  "a UART's pins as its frames' bits at the program's baud": 'os pinos de uma UART como os bits das suas tramas ao baud do programa',
  "an SPI master's SCK and SDO as its words' bits at its rate and mode, SDI read at its sampling edges; an I²C master's SCL and SDA, open drain, as its events' bits at its rate, no clock stretching":
    'SCK e SDO de um mestre SPI como os bits das suas palavras ao seu ritmo e no seu modo, SDI lido nos seus flancos de amostragem; SCL e SDA de um mestre I²C, em dreno aberto, como os bits dos seus eventos ao seu ritmo, sem prolongamento do relógio',
  "the PMP's pin waveforms; SPI's and I²C's slave modes": 'as formas de onda dos pinos do PMP; os modos periférico do SPI e do I²C',
  // an Arduino Uno R4's
  "the Cortex-M4F instruction by instruction at ICLK (as its clock registers set it): its exceptions, NVIC, SysTick, DSP instructions and FPU":
    'o Cortex-M4F instrução a instrução a ICLK (como os seus registos de relógio o configuram): as suas exceções, o NVIC, o SysTick, as instruções DSP e a FPU',
  "the RA4M1's clocks, ports, interrupt links (ICU), AGT timers, GPT timers with their PWM, 14-bit ADC, SPI0 and SPI1, IIC0 and IIC1, and SCI0, SCI1, SCI2 and SCI9 as UARTs":
    'os relógios, os portos, as ligações de interrupções (ICU), os temporizadores AGT, os temporizadores GPT com o seu PWM, o ADC de 14 bits, o SPI0 e o SPI1, o IIC0 e o IIC1 do RA4M1, e o SCI0, o SCI1, o SCI2 e o SCI9 como UARTs',
  "the instructions' cycles as the Cortex-M4 manual gives them, no flash wait states; an oscillator is stable as soon as it is started":
    'os ciclos das instruções como o manual do Cortex-M4 os dá, sem ciclos de espera da flash; um oscilador está estável logo que arranca',
  "an ADC input at its circuit's voltage, else its pin's level, 0 V or 5 V, with no noise and no error; the temperature sensor at 25 °C":
    'uma entrada do ADC à tensão do seu circuito, senão ao nível do seu pino, 0 V ou 5 V, sem ruído nem erro; o sensor de temperatura a 25 °C',
  "Arduino's bootloader (the program is started at 0x4000, as after it), the GPT timers' input capture, dead time and starts by a pin, the ADC's triggers, group scan and comparison, the DAC, CAN, the USB, the RTC, the watchdogs, DMA: each said":
    'o bootloader do Arduino (o programa arranca em 0x4000, como depois dele), a captura, o tempo morto e o arranque por um pino dos temporizadores GPT, os disparos, o varrimento por grupos e a comparação do ADC, o DAC, o CAN, o USB, o RTC, os watchdogs, o DMA: cada um é dito',
  // an Explorer 16/32's dsPIC33 (#5506)
  "the dsPIC33EP512MU810 instruction by instruction at Fcy, from its data sheet (DS70616G), not compared with MPLAB X's simulator yet: its core with the DSP engine, its ports, PPS, timers, input captures and output compares, UARTs, both A/D converters, interrupts and watchdog":
    'o dsPIC33EP512MU810 instrução a instrução a Fcy, da sua folha de dados (DS70616G), ainda não comparado com o simulador do MPLAB X: o seu núcleo com o motor DSP, os seus portos, o PPS, os temporizadores, as capturas de entrada e as comparações de saída, as UARTs, os dois conversores A/D, as interrupções e o watchdog',
  "the Explorer 16/32 around it, by its module MA330025-1's pins: its buttons' pull-ups, the potentiometer (AN5), the temperature sensor (AN4), the 16x2 LCD on the parallel port, the 25LC256 EEPROM on SPI":
    'a Explorer 16/32 à sua volta, pelos pinos do seu módulo MA330025-1: os pull-ups dos seus botões, o potenciómetro (AN5), o sensor de temperatura (AN4), o LCD 16x2 no porto paralelo, a EEPROM 25LC256 no SPI',
  "the parallel port's pin waveforms; SPI's and I²C's slave modes; the motor control PWM, the quadrature encoders, the DMA, the USB, CAN, the data converter interface, the comparators, the CRC, the real-time clock and the writes to its flash: each said when the program turns it on":
    'as formas de onda dos pinos do porto paralelo; os modos periférico do SPI e do I²C; o PWM de controlo de motores, os encoders em quadratura, o DMA, o USB, o CAN, a interface de conversores de dados, os comparadores, o CRC, o relógio de tempo real e as escritas na sua flash: cada um dito quando o programa o liga',
  // an Arduino Uno R4 WiFi's own
  'the 12 x 8 LED matrix, scanned by the program on its eleven pins': 'a matriz de LEDs 12 x 8, varrida pelo programa nos seus onze pinos',
  'an LED of the matrix: its share of the last 50 ms against 1/96, an LED scanned alone; that much or more is fully lit, less is dimmer':
    'um LED da matriz: a sua parte dos últimos 50 ms face a 1/96, a de um LED varrido sozinho; essa ou mais é aceso por inteiro, menos é mais fraco',
  'the USB serial port: the ESP32-S3 between SCI9 (P109, P110) and the USB is a plain wire': 'a porta série USB: o ESP32-S3 entre o SCI9 (P109, P110) e o USB é um simples fio',
  'the ESP32-S3: its Wi-Fi, its Bluetooth and its own program (nothing answers on SCI1); the Qwiic connector, the battery pin (VRTC) and OFF':
    'o ESP32-S3: o seu Wi-Fi, o seu Bluetooth e o seu próprio programa (nada responde no SCI1); o conector Qwiic, o pino da pilha (VRTC) e OFF',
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
  "the ESP32's processor running the firmware of its flash image, in Espressif's QEMU; its UART0's bytes, both ways, at its cable's baud and frame":
    'o processador do ESP32 a correr o firmware da sua imagem da flash, no QEMU da Espressif; os bytes da sua UART0, nos dois sentidos, ao baud e trama do seu cabo',
  "the time: QEMU runs at the computer's speed, not at the chip's, and the bench in real time beside it; its bytes reach the bench some milliseconds after they were sent; a run is not repeated the same":
    'o tempo: o QEMU corre à velocidade do computador, não à do chip, e a bancada em tempo real ao seu lado; os seus bytes chegam à bancada alguns milissegundos depois de enviados; uma execução não se repete igual',
  'its pins in the circuit (GPIO, PWM), its ADC, SPI and I²C, its UARTs but UART0, its Wi-Fi and Bluetooth':
    'os seus pinos no circuito (GPIO, PWM), o seu ADC, SPI e I²C, as suas UARTs além da UART0, o seu Wi-Fi e Bluetooth',
  "a Zynq's processing system, behavioural: Silinx's C interpreter runs the program's bare-metal C, its memory-mapped registers the PS's model's (its UART, GPIO banks 0, 2 and 3, M_AXI_GP0's window), the PS as Silinx's ps7_init sets it up":
    'o sistema de processamento de um Zynq, comportamental: o interpretador de C do Silinx corre o C sem sistema operativo do programa, os seus registos mapeados em memória os do modelo do PS (a sua UART, os bancos de GPIO 0, 2 e 3, a janela de M_AXI_GP0), o PS como o ps7_init do Silinx o configura',
  "the program's timing: each step of the interpreter one clock of the Cortex-A9, not its instructions' cycles; the UART's frames at the baud its registers make; a function in the PL cycle by cycle at FCLK0, the AXI transfers of its registers taking no time":
    'a temporização do programa: cada passo do interpretador um ciclo de relógio do Cortex-A9, não os ciclos das suas instruções; as tramas da UART ao baud que os seus registos dão; uma função na PL ciclo a ciclo a FCLK0, as transferências AXI dos seus registos sem tempo',
  "the ARM instructions, the caches and the DDR, interrupts, the UART's receiver, the PS's other peripherals (an access to one stops the run, said)":
    'as instruções ARM, as caches e a DDR, as interrupções, o recetor da UART, os outros periféricos do PS (um acesso a um deles para a execução, dito)',
  "a Zynq's processing system: the program's compiled ARM and Thumb instructions run one by one on a Cortex-A9, in the on-chip memory (or its board's DDR, its bytes only), with its modes and exceptions; its memory-mapped registers the PS's model's (its UART, GPIO banks 0, 2 and 3, M_AXI_GP0's window, the interrupt controller's of the PL's IRQ_F2P[0]), the PS as Silinx's ps7_init sets it up":
    'o sistema de processamento de um Zynq: as instruções ARM e Thumb do programa compilado corridas uma a uma num Cortex-A9, na memória interna do chip (ou na DDR da sua placa, só os seus bytes), com os seus modos e exceções; os seus registos mapeados em memória os do modelo do PS (a sua UART, os bancos de GPIO 0, 2 e 3, a janela de M_AXI_GP0, os do controlador de interrupções para a IRQ_F2P[0] da PL), o PS como o ps7_init do Silinx o configura',
  "the program's timing: each instruction one clock of the Cortex-A9, not its real cycles; the UART's frames at the baud its registers make; a function in the PL cycle by cycle at FCLK0, the AXI transfers of its registers taking no time; the PL's interrupt reaching the program 1 µs late":
    'a temporização do programa: cada instrução um ciclo de relógio do Cortex-A9, não os seus ciclos reais; as tramas da UART ao baud que os seus registos dão; uma função na PL ciclo a ciclo a FCLK0, as transferências AXI dos seus registos sem tempo; a interrupção da PL chega ao programa 1 µs depois',
  "the floating-point and NEON instructions (one stops the run, said), the caches, the MMU and the DDR's controller, the other interrupts, the second core, the UART's receiver, the PS's other peripherals (an access to one stops the run, said)":
    'as instruções de vírgula flutuante e NEON (uma delas para a execução, dito), as caches, a MMU e o controlador da DDR, as outras interrupções, o segundo núcleo, o recetor da UART, os outros periféricos do PS (um acesso a um deles para a execução, dito)',
};

// the warnings of a program that uses what its engine leaves out, each said once a run after its device's name
const USES = {
  // core/bench-sim-avr-omits.js
  "the SPI as a peripheral (SPCR's MSTR 0) is not simulated: it answers no master": 'o SPI como periférico (MSTR de SPCR a 0) não é simulado: não responde a nenhum mestre',
  'the TWI (I²C) as a peripheral (its address in TWAR) is not simulated: it answers no master': 'o TWI (I²C) como periférico (o seu endereço em TWAR) não é simulado: não responde a nenhum mestre',
  "the analog comparator is not simulated: its output (ACSR's ACO) stays 0, with no interrupt": 'o comparador analógico não é simulado: a sua saída (ACO de ACSR) fica a 0, sem interrupção',
  "the program refuses a request of the computer's (its USB's STALLRQ): its serial port does not open": 'o programa recusa um pedido do computador (STALLRQ do seu USB): a sua porta série não abre',
  "the USB's clock is not 48 MHz (PLLFRQ, PLLCSR's PINDIV): the computer does not see the board": 'o relógio do USB não é de 48 MHz (PLLFRQ, PINDIV de PLLCSR): o computador não vê a placa',
  "the external memory interface (XMCRA's SRE) is not simulated: its addresses past the RAM hold nothing": 'a interface de memória externa (SRE de XMCRA) não é simulada: os seus endereços para lá da RAM nada têm',
  "timer 2's own crystal (ASSR's AS2) is not simulated: the timer goes on with the CPU's clock": 'o cristal próprio do temporizador 2 (AS2 de ASSR) não é simulado: o temporizador continua com o relógio da CPU',
  // core/bench-sim-rp2040-omits.js
  'the second core is not simulated: a program that starts it (_thread, multicore_launch_core1) waits for it for ever': 'o segundo núcleo não é simulado: um programa que o arranca (_thread, multicore_launch_core1) espera por ele para sempre',
  'the USB port of a C program is not simulated: no computer is connected to it': 'a porta USB de um programa em C não é simulada: não há nenhum computador ligado a ela',
  // packages/silinx-pic24/src/pic16/omits.js, ports.js, usart.js
  "the program memory's access (EECON1's RD and WR with EEPGD 1) is not emulated: nothing is read or written": 'o acesso à memória de programa (RD e WR de EECON1 com EEPGD a 1) não é emulado: nada é lido nem escrito',
  "the comparators (CMCON's CM) are not emulated: their outputs stay 0": 'os comparadores (CM de CMCON) não são emulados: as suas saídas ficam a 0',
  "the comparators' voltage reference (CVRCON's CVREN) is not emulated": 'a referência de tensão dos comparadores (CVREN de CVRCON) não é emulada',
  "the SSP (SSPCON's SSPEN: SPI, and I2C as a slave) is not emulated: RB1, RB2, RB4 and RB5 stay ports": 'o SSP (SSPEN de SSPCON: SPI, e I2C como periférico) não é emulado: RB1, RB2, RB4 e RB5 continuam portos',
  "the internal oscillator's calibration (OSCCAL) is not emulated: it stays at 4 MHz": 'a calibração do oscilador interno (OSCCAL) não é emulada: fica nos 4 MHz',
  "the ultra low-power wake-up (PCON's ULPWUE) is not emulated: RA0 is not discharged": 'o despertar de consumo ultrabaixo (ULPWUE de PCON) não é emulado: RA0 não é descarregado',
  "comparator C2's output in step with Timer1 (CMCON1's C2SYNC) is not emulated: it changes at once": 'a saída do comparador C2 em sincronia com o Timer1 (C2SYNC de CMCON1) não é emulada: muda de imediato',
  "the PWM's automatic shutdown (ECCPAS) is not emulated: the PWM goes on": 'a paragem automática do PWM (ECCPAS) não é emulada: o PWM continua',
  "the internal oscillator's tuning (OSCTUNE) is not emulated: it stays at its calibrated frequency": 'o ajuste do oscilador interno (OSCTUNE) não é emulado: fica na sua frequência calibrada',
  "the Parallel Slave Port (TRISE's PSPMODE) is not emulated: PORTD and PORTE stay ports": 'o Parallel Slave Port (PSPMODE de TRISE) não é emulado: PORTD e PORTE continuam portos',
  // packages/silinx-msp430/src/system.js
  'the CRC module (CRCDI, CRCINIRES) is not emulated: no checksum is computed': 'o módulo CRC (CRCDI, CRCINIRES) não é emulado: nenhuma soma de verificação é calculada',
  "LPM3.5 and LPM4.5 (PMMCTL0's PMMREGOFF) are not emulated: the device goes into LPM3 or LPM4": 'LPM3.5 e LPM4.5 (PMMREGOFF de PMMCTL0) não são emulados: o dispositivo entra em LPM3 ou LPM4',
};
// The engines' own warnings (#9830): what silinx-cortexm, silinx-pic24 and silinx-msp430 say while a program runs, as
// the code writes them, {} each value put in (its Portuguese: {1} the first, {2} the second…). A value that is a text of
// its own (a fault's reason, a word chosen) is looked up in WARNING_PARTS, which are never translated alone.
const WARNINGS = {
  // packages/silinx-cortexm/src: the core
  'lockup: {}': 'bloqueio (lockup): {1}',
  "the core's register at {} is not modelled: it reads as 0{}": 'o registo do núcleo em {1} não é modelado: lê-se como 0{2}',
  "DCRSR written while the core runs: no register transferred (halt it first, DHCSR's C_HALT)": 'DCRSR escrito com o núcleo a correr: nenhum registo transferido (pará-lo primeiro, C_HALT de DHCSR)',
  "DCRSR's REGSEL {} names no register: it reads 0": 'o REGSEL {1} de DCRSR não é de nenhum registo: lê-se 0',
  "DCRSR's REGSEL {} names no register: the write is ignored": 'o REGSEL {1} de DCRSR não é de nenhum registo: a escrita é ignorada',
  '{} driven to {} by the part and to {} from outside: a short circuit on the board': '{1} posto a {2} pelo chip e a {3} de fora: um curto-circuito na placa',
  '{} is not modelled yet: its registers read 0 and ignore writes (at 0x{})': '{1} ainda não é modelado: os seus registos leem-se a 0 e ignoram as escritas (em 0x{2})',
  // the STM32
  "{} {} while its clock is off (RCC->{}'s {}): {}": '{1} {2} com o seu relógio desligado ({4} de RCC->{3}): {5}',
  "{}: arbitration lost (ARLO): a 1 it sent read back as 0, another master's": '{1}: arbitragem perdida (ARLO): um 1 que enviou foi lido como 0, o de outro mestre',
  "{}: a 10-bit address's header (0x{}) is sent as a 7-bit address: 10-bit addresses are not modelled": '{1}: o cabeçalho de um endereço de 10 bits (0x{2}) é enviado como um endereço de 7 bits: os endereços de 10 bits não são modelados',
  "{}: SMBus and PEC (CR1's SMBUS, ENPEC) are not modelled": '{1}: o SMBus e o PEC (SMBUS e ENPEC de CR1) não são modelados',
  '{}: START asked for while the bus is busy (SCL or SDA low): it waits': '{1}: START pedido com o barramento ocupado (SCL ou SDA a 0): espera',
  "{}: its DMA requests (CR2's DMAEN) are not modelled": '{1}: os seus pedidos de DMA (DMAEN de CR2) não são modelados',
  "{}: its DMA requests (CR2's TXDMAEN, RXDMAEN) are not modelled": '{1}: os seus pedidos de DMA (TXDMAEN e RXDMAEN de CR2) não são modelados',
  'FLASH->KEYR written with a wrong key: the flash stays locked until a reset': 'FLASH->KEYR escrito com uma chave errada: a flash fica bloqueada até um reset',
  'FLASH->AR (0x{}) is not in the flash: no page erased': 'FLASH->AR (0x{1}) não está na flash: nenhuma página apagada',
  "FLASH->CR's SNB ({}) names no sector of the part's flash": 'o SNB de FLASH->CR ({1}) não é de nenhum setor da flash do chip',
  "the F1's flash is programmed by halfwords: a byte or word write sets PGERR": 'a flash do F1 é programada em meias palavras: uma escrita de um byte ou de uma palavra põe PGERR a 1',
  "a write into the flash without FLASH->CR's PG sets PGSERR": 'uma escrita na flash sem o PG de FLASH->CR põe PGSERR a 1',
  "{}: a conversion started with the ADC off (CR2's ADON)": '{1}: uma conversão iniciada com o ADC desligado (ADON de CR2)',
  "{}'s clock at {} MHz, past its {} MHz ({})": 'o relógio do {1} a {2} MHz, acima dos seus {3} MHz ({4})',
  "{}: a master whose NSS is low (CR1's SSM and SSI, or its NSS pin): a mode fault (MODF), SPE and MSTR cleared": '{1}: um mestre com o NSS a 0 (SSM e SSI de CR1, ou o seu pino NSS): uma falha de modo (MODF), SPE e MSTR postos a 0',
  "{}: DR written with the SPI off (CR1's SPE): the frame is lost": '{1}: DR escrito com o SPI desligado (SPE de CR1): a trama perde-se',
  "{}: the I²S mode (I2SCFGR's I2SMOD) is not modelled": '{1}: o modo I²S (I2SMOD de I2SCFGR) não é modelado',
  '{}: the slave mode (SPE with MSTR clear) is not modelled: it shifts nothing': '{1}: o modo periférico (SPE com MSTR a 0) não é modelado: não desloca nada',
  "{}: the CRC (CR1's CRCEN) is not modelled": '{1}: o CRC (CRCEN de CR1) não é modelado',
  "{}: the bidirectional and receive-only modes (CR1's BIDIMODE, RXONLY) are not modelled": '{1}: os modos bidirecional e só de receção (BIDIMODE e RXONLY de CR1) não são modelados',
  'HSE turned on without HSEBYP: the board has no crystal (its 8 MHz comes from outside), so HSERDY never rises': 'HSE ligado sem HSEBYP: a placa não tem cristal (os seus 8 MHz vêm de fora), por isso HSERDY nunca sobe',
  "the PLL's input {} (its source / PLLM) is out of its range, 1 to 2 MHz": 'a entrada da PLL, {1} (a sua fonte / PLLM), está fora da sua gama, 1 a 2 MHz',
  "the PLL's VCO at {} (× PLLN) is out of its range, {} to 432 MHz": 'o VCO da PLL a {1} (× PLLN) está fora da sua gama, {2} a 432 MHz',
  "{} at {}, past the {}'s {}": '{1} a {2}, acima dos {4} do {3}',
  "HCLK at {} needs {} flash wait state{} (FLASH->ACR's LATENCY), it has {}: the part would fetch wrong instructions": 'HCLK a {1} precisa de {2} ciclo(s) de espera da flash (LATENCY de FLASH->ACR), tem {4}: o chip leria instruções erradas',
  "HCLK at {} without the over-drive (PWR->CR's ODEN, then ODSWEN): past the {} it gives ({})": 'HCLK a {1} sem o over-drive (ODEN de PWR->CR, depois ODSWEN): acima dos {2} que permite ({3})',
  "HCLK at {} with the regulator's scale {} (PWR->CR's VOS): past the {} it gives ({})": 'HCLK a {1} com o regulador na escala {2} (VOS de PWR->CR): acima dos {3} que permite ({4})',
  "HCLK at {} with the regulator's scale {} (PWR->CR's VOS) and the over-drive: past the {} it gives ({})": 'HCLK a {1} com o regulador na escala {2} (VOS de PWR->CR) e o over-drive: acima dos {3} que permite ({4})',
  "the PLL's settings (CFGR's PLLSRC, PLLXTPRE, PLLMUL) changed while it is on: kept as they were (RM0008: written only with the PLL off)": 'a configuração da PLL (PLLSRC, PLLXTPRE e PLLMUL de CFGR) mudada com ela ligada: fica como estava (RM0008: só se escreve com a PLL desligada)',
  'PLLCFGR written while the PLL is on: kept as it was ({}: written only with the PLL off)': 'PLLCFGR escrito com a PLL ligada: fica como estava ({1}: só se escreve com a PLL desligada)',
  '{}: a character written with no baud rate (BRR is 0): it is not sent': '{1}: um carácter escrito sem baud (BRR a 0): não é enviado',
  "{}: DR written with the transmitter off (CR1's UE and TE): the character is lost": '{1}: DR escrito com o transmissor desligado (UE e TE de CR1): o carácter perde-se',
  "{} is an output, but the debug port keeps it (AFIO->MAPR's SWJ_CFG): it drives nothing": '{1} é uma saída, mas a porta de depuração fica com ele (SWJ_CFG de AFIO->MAPR): não põe nenhum nível no pino',
  // the RA4M1
  "{} {} while its module is stopped ({}'s bit {} is 1): {}": '{1} {2} com o seu módulo parado (o bit {4} de {3} está a 1): {5}',
  "{}'s mode {} (AGTMR1's TMOD) is not modelled: it counts as a timer": 'o modo {2} do {1} (TMOD de AGTMR1) não é modelado: conta como temporizador',
  "IELSR{}'s DTCE is set: the DTC is not modelled": 'DTCE de IELSR{1} está a 1: o DTC não é modelado',
  "{}'s PFS written while PWPR protects it (PFSWE is 0): the write is lost": 'o PFS de {1} escrito com PWPR a protegê-lo (PFSWE a 0): a escrita perde-se',
  "{}'s clock on its SCK pin (SCR's CKE) is not modelled": 'o relógio do {1} no seu pino SCK (CKE de SCR) não é modelado',
  "{} at {}, past the {} of the {} mode (OPCM in OPCCR)": '{1} a {2}, acima dos {3} do modo {4} (OPCM em OPCCR)',
  "MEMWAIT is 1 in the {} mode: only the High-speed mode allows it (OPCM in OPCCR)": 'MEMWAIT está a 1 no modo {1}: só o modo High-speed o permite (OPCM em OPCCR)',
  "AGT0 counts its own underflows (AGTMR1's TCK is 5): only AGT1 can; it does not count": 'AGT0 conta os seus próprios underflows (TCK de AGTMR1 a 5): só o AGT1 o pode fazer; não conta',
  "{} started while it is in standby (ADHVREFCNT's ADSLP is 1): it does not convert": '{1} arrancado enquanto está em standby (ADSLP de ADHVREFCNT a 1): não converte',
  '{} started with no channel selected (ADANSA0, ADANSA1): nothing is converted': '{1} arrancado sem nenhum canal escolhido (ADANSA0, ADANSA1): nada é convertido',
  "{}'s group scan (ADCSR's ADCS is 1) is not modelled: group A is scanned once, as the program starts it": 'o varrimento por grupos do {1} (ADCS de ADCSR a 1) não é modelado: o grupo A é varrido uma vez, quando o programa o arranca',
  "{}'s scan mode 3 (ADCSR's ADCS) is prohibited: it scans once": 'o modo de varrimento 3 do {1} (ADCS de ADCSR) é proibido: varre uma vez',
  "{}'s double trigger mode (ADCSR's DBLE) is not modelled: the channels of ADANSA0 and ADANSA1 are scanned": 'o modo de duplo disparo do {1} (DBLE de ADCSR) não é modelado: são varridos os canais de ADANSA0 e ADANSA1',
  "{}'s temperature sensor or internal reference (ADEXICR) is converted alone, in a single scan: its other channels are not": 'o sensor de temperatura ou a referência interna do {1} (ADEXICR) é convertido sozinho, num varrimento único: os outros canais não o são',
  "{}'s accuracy {} (ADCER's ADPRC) is prohibited: it converts in 12 bits": 'a precisão {2} do {1} (ADPRC de ADCER) é proibida: converte em 12 bits',
  "{}'s ADADC at 0x{} is prohibited (a mean of 2 or 4 conversions; a sum of 16 in 12 bits only)": 'ADADC do {1} a 0x{2} é proibido (uma média de 2 ou 4 conversões; uma soma de 16 só em 12 bits)',
  "{} started with no reference (ADHVREFCNT's HVSEL is 3): its results are 0": '{1} arrancado sem referência (HVSEL de ADHVREFCNT a 3): os seus resultados são 0',
  "{}'s temperature sensor or internal reference cannot be converted against the internal reference (ADHVREFCNT's HVSEL is 2)": 'o sensor de temperatura ou a referência interna do {1} não se pode converter contra a referência interna (HVSEL de ADHVREFCNT a 2)',
  "{}'s clock (PCLKC) at {}, out of its range, 1 to {} MHz": 'o relógio do {1} (PCLKC) a {2}, fora da sua gama, 1 a {3} MHz',
  "{}'s PCLKB at {} and PCLKC at {}: their ratio is to be 8, 4, 2, 1, 1/2 or 1/4": 'PCLKB do {1} a {2} e PCLKC a {3}: a sua razão tem de ser 8, 4, 2, 1, 1/2 ou 1/4',
  "{}'s sampling time of {} states (its register at offset 0x{}): at least 5": 'o tempo de amostragem do {1} de {2} estados (o seu registo no deslocamento 0x{3}): pelo menos 5',
  "{}'s temperature sensor or internal reference sampled for {} µs: at least 5 µs (ADSSTRT, ADSSTRO)": 'o sensor de temperatura ou a referência interna do {1} amostrado durante {2} µs: pelo menos 5 µs (ADSSTRT, ADSSTRO)',
  "{} converted: the board's part has no pin for it, it reads 0": '{1} convertido: o chip da placa não tem pino para ele, lê-se 0',
  "{} ({}) converted while its pin is not an analog one (PmnPFS's ASEL is 0)": '{1} ({2}) convertido sem o seu pino ser analógico (ASEL de PmnPFS a 0)',
  "{}'s comparison with its windows (ADCMPCR) is not modelled: no event and no flag of it comes": 'a comparação do {1} com as suas janelas (ADCMPCR) não é modelada: não surge nenhum evento nem flag dela',
  "{}'s disconnection detection (ADDISCR) is not modelled: it converts as without it": 'a deteção de desconexão do {1} (ADDISCR) não é modelada: converte como sem ela',
  "{}'s register at offset 0x{} changed during a scan: it is to be set while ADST is 0": 'o registo do {1} no deslocamento 0x{2} mudou durante um varrimento: define-se com ADST a 0',
  "{}'s ADHSC changed while it is not in standby (ADHVREFCNT's ADSLP is 0)": 'ADHSC do {1} mudou sem ele estar em standby (ADSLP de ADHVREFCNT a 0)',
  "{}'s start by a trigger (ADCSR's TRGE) is not modelled: only the program's ADST starts it": 'o arranque do {1} por um disparo (TRGE de ADCSR) não é modelado: só o ADST do programa o arranca',
  "{}'s sources in {} (a pin's edges, events) are not modelled: only the program starts, stops and clears it": 'as fontes do {1} em {2} (flancos de um pino, eventos) não são modeladas: só o programa o arranca, para e põe a zero',
  "{}'s count of a pin's edges or of events (GTUPSR, GTDNSR) is not modelled: it does not count": 'a contagem de flancos de um pino ou de eventos do {1} (GTUPSR, GTDNSR) não é modelada: não conta',
  "{}'s input capture (GTICASR, GTICBSR) is not modelled: nothing is captured": 'a captura do {1} (GTICASR, GTICBSR) não é modelada: nada é capturado',
  "{}'s output disable (GTINTAD's GRPABH and GRPABL) is not modelled: its outputs go on": 'o corte das saídas do {1} (GRPABH e GRPABL de GTINTAD) não é modelado: as saídas continuam',
  "{}'s dead time (GTDTCR's TDE) is not modelled: GTCCRB is as written": 'o tempo morto do {1} (TDE de GTDTCR) não é modelado: GTCCRB fica como escrito',
  "{}'s register at offset 0x{} written while its GTWP protects it (WP is 1): the write is lost": 'o registo do {1} no deslocamento 0x{2} escrito com o seu GTWP a protegê-lo (WP a 1): a escrita perde-se',
  "{}'s GTCNT written while it counts: the write is lost": 'GTCNT do {1} escrito enquanto conta: a escrita perde-se',
  "{}'s GTCNT starts past its GTPR, which the manual forbids: it counts to its last value": 'GTCNT do {1} arranca acima do seu GTPR, o que o manual proíbe: conta até ao seu último valor',
  "{}'s GTPR is 0 in a triangle wave: it does not count": 'GTPR do {1} está a 0 numa onda triangular: não conta',
  "{}'s mode or prescaler (GTCR's MD, TPCS) changed while it counts: they are to be set while it is stopped": 'o modo ou o prescaler do {1} (MD, TPCS de GTCR) mudou enquanto conta: definem-se com ele parado',
  "{}'s mode {} (GTCR's MD) is prohibited: it counts as a saw wave": 'o modo {2} do {1} (MD de GTCR) é proibido: conta como onda em dente de serra',
  "{}'s prescaler {} (GTCR's TPCS) is prohibited: it does not count": 'o prescaler {2} do {1} (TPCS de GTCR) é proibido: não conta',
  "{}: {} written while it transmits or receives (SCR's TE or RE is 1): the write is lost": '{1}: {2} escrito enquanto transmite ou recebe (TE ou RE de SCR a 1): a escrita perde-se',
  "{}: TDR written with the transmitter off (SCR's TE): the character is lost": '{1}: TDR escrito com o transmissor desligado (TE de SCR): o carácter perde-se',
  "{}: SPDR written with the SPI off (SPCR's SPE): the frame is lost": '{1}: SPDR escrito com o SPI desligado (SPE de SPCR): a trama perde-se',
  "{}: SPDR written while its transmit buffer is full (SPSR's SPTEF is 0): the frame is lost": '{1}: SPDR escrito com o seu buffer de transmissão cheio (SPTEF de SPSR a 0): a trama perde-se',
  '{}: SPDR accessed by {} bits where SPDCR (SPBYT, SPLW) says {}: prohibited': '{1}: SPDR acedido a {2} bits quando SPDCR (SPBYT, SPLW) diz {3}: proibido',
  "{}: {} bits (SPCMD0's SPB) with SPDR accessed by {} (SPDCR): prohibited": '{1}: {2} bits (SPB de SPCMD0) com SPDR acedido a {3} (SPDCR): proibido',
  "{}: SPCMD0's SSLA {}: prohibited, no slave is selected": '{1}: SSLA de SPCMD0 a {2}: proibido, nenhum periférico é selecionado',
  "{}: {} changed while the SPI is on (SPCR's SPE is 1): prohibited": '{1}: {2} mudou com o SPI ligado (SPE de SPCR a 1): proibido',
  "{}: SPCR's SPE set while SPSR's MODF is 1: it stays 0": '{1}: SPE de SPCR posto a 1 com MODF de SPSR a 1: fica a 0',
  "{}: a slave without SSL0 (SPCR's SPMS) with CPHA 0: prohibited": '{1}: um periférico sem SSL0 (SPMS de SPCR) com CPHA a 0: proibido',
  '{}: a slave with CPHA 0 takes one frame at each assertion of SSL0: the clock that follows it is ignored': '{1}: um periférico com CPHA a 0 recebe uma trama em cada ativação de SSL0: o relógio que se segue é ignorado',
  "{}: SSL0 negated in the middle of a frame (SPCR's MODFEN is 0: no mode fault): the frame is lost": '{1}: SSL0 desativado a meio de uma trama (MODFEN de SPCR a 0: sem falha de modo): a trama perde-se',
  "{}: a start condition asked with no pin given to its {} (PmnPFS): it is not sent": '{1}: uma condição de start pedida sem pino dado ao seu {2} (PmnPFS): não é enviada',
  "{}: {}'s {} with {} noise filter stages (ICMR3's NF): it is to be at least {}": '{1}: {2} a {3} com {4} andares do filtro de ruído (NF de ICMR3): tem de ser pelo menos {5}',
  '{}: its {} ({}) has no pull-up: released, it does not rise': '{1}: o seu {2} ({3}) não tem pull-up: libertado, não sobe',
  "{}: ICCR1 written with its SOWP, SCLO and SDAO at 0: it holds SCL and SDA low": '{1}: ICCR1 escrito com SOWP, SCLO e SDAO a 0: mantém SCL e SDA a 0',
  "{}: a condition asked (ICCR2) while it is off (ICCR1's ICE is 0) or in reset (IICRST): it is not sent": '{1}: uma condição pedida (ICCR2) com ele desligado (ICE de ICCR1 a 0) ou em reset (IICRST): não é enviada',
  "{}: ICDRT written while a restart condition is asked (ICCR2's RS is 1): the byte is lost": '{1}: ICDRT escrito com uma condição de restart pedida (RS de ICCR2 a 1): o byte perde-se',
  "{}: ICDRT written in receive mode (ICCR2's TRS is 0): it is not sent": '{1}: ICDRT escrito em modo de receção (TRS de ICCR2 a 0): não é enviado',
  "{}: ICDRT written while it is full (ICSR2's TDRE is 0): the byte that waited in it is lost": '{1}: ICDRT escrito com ele cheio (TDRE de ICSR2 a 0): o byte que lá esperava perde-se',
  "{}: ICDRT written while ICSR2's NACKF is still 1: nothing is sent until it is cleared": '{1}: ICDRT escrito com NACKF de ICSR2 ainda a 1: nada é enviado até ser posto a 0',
  "{}: ICMR1's BC written (its BCWP is 0): the bit counter is not modelled as written": '{1}: BC de ICMR1 escrito (BCWP a 0): a escrita do contador de bits não é modelada',
  "{}: the wakeup (ICWUR's WUE) is not modelled": '{1}: o despertar (WUE de ICWUR) não é modelado',
  "{}'s clock synchronous mode (SMR's CM) is not modelled": 'o modo síncrono do {1} (CM de SMR) não é modelado',
  "{}'s FIFOs (FCR's FM) are not modelled": 'os FIFO do {1} (FM de FCR) não são modelados',
  "ICLK at {} needs a flash wait (MEMWAIT = 1): the part would fetch wrong instructions": 'ICLK a {1} precisa de uma espera da flash (MEMWAIT = 1): o chip leria instruções erradas',
  "SYSTEM's register at 0x{} written while PRCR protects it (PRC{} is 0): the write is lost": 'o registo de SYSTEM em 0x{1} escrito com PRCR a protegê-lo (PRC{2} a 0): a escrita perde-se',
  "SCKSCR selects {}, which does not run: the clock is kept": 'SCKSCR escolhe {1}, que não está a funcionar: o relógio mantém-se',
  "{} is the system clock: it is not stopped": '{1} é o relógio do sistema: não é parado',
  // the RP2350
  'a part of the image at {} ({} bytes) is not in the flash: it is left out': 'uma parte da imagem em {1} ({2} bytes) não está na flash: fica de fora',
  "{} {} while it is held in reset (RESETS->RESET's {}): {}": '{1} {2} enquanto está mantido em reset ({3} de RESETS->RESET): {4}',
  "{}: a frame written with no clock (SSPCPSR's CPSDVSR, clk_peri): it is not sent": '{1}: uma trama escrita sem relógio (CPSDVSR de SSPCPSR, clk_peri): não é enviada',
  "{}: the TI and National Microwire frame formats (SSPCR0's FRF) are not modelled: Motorola's is shifted": '{1}: os formatos de trama da TI e Microwire da National (FRF de SSPCR0) não são modelados: é deslocado o da Motorola',
  "{}: the slave mode (SSPCR1's MS) is not modelled: it drives and shifts nothing": '{1}: o modo periférico (MS de SSPCR1) não é modelado: não põe nada nos pinos nem desloca nada',
  "{}: the loopback (SSPCR1's LBM) is not modelled": '{1}: o loopback (LBM de SSPCR1) não é modelado',
  '{}: SSPDR written with the transmit FIFO full: the frame is lost': '{1}: SSPDR escrito com o FIFO de transmissão cheio: a trama perde-se',
  "ADC: a conversion started with clk_adc stopped (CLOCKS' CLK_ADC_CTRL): it never ends": 'ADC: uma conversão iniciada com clk_adc parado (CLK_ADC_CTRL de CLOCKS): nunca acaba',
  "ADC: input {} is the RP2350B's (GPIO {}), not on the RP2350A: it reads 0": 'ADC: a entrada {1} é do RP2350B (GPIO {2}), não existe no RP2350A: lê-se 0',
  "the double-precision coprocessor's (DCP, CP{}) instruction 0x{} 0x{} does not exist": 'a instrução 0x{2} 0x{3} do coprocessador de precisão dupla (DCP, CP{1}) não existe',
  "GP{}'s function {} is not modelled yet: the pin is not driven by it": 'a função {2} do GP{1} ainda não é modelada: não põe nenhum nível no pino',
  "DMA: channel {}'s TRANS_COUNT mode {} (trigger self, endless) is not modelled: a normal count": 'DMA: o modo {2} do TRANS_COUNT do canal {1} (dispara-se a si próprio, sem fim) não é modelado: uma contagem normal',
  'DMA: the DREQ {} (TREQ_SEL) is not modelled: the channel waits': 'DMA: o DREQ {1} (TREQ_SEL) não é modelado: o canal espera',
  "DMA: channel {}'s read at 0x{} failed (no memory or device there): the channel stopped": 'DMA: a leitura do canal {1} em 0x{2} falhou (não há aí memória nem dispositivo): o canal parou',
  "DMA: channel {}'s written at 0x{} failed (no memory or device there): the channel stopped": 'DMA: a escrita do canal {1} em 0x{2} falhou (não há aí memória nem dispositivo): o canal parou',
  "DMA: the CRC sniffer (CTRL_TRIG's SNIFF_EN) is not modelled": 'DMA: o cálculo do CRC (o sniffer, SNIFF_EN de CTRL_TRIG) não é modelado',
  'DMA: the CRC sniffer (SNIFF_CTRL) is not modelled': 'DMA: o cálculo do CRC (o sniffer, SNIFF_CTRL) não é modelado',
  '{} written while LOCKED: the write is ignored': '{1} escrito com LOCKED a 1: a escrita é ignorada',
  'POWMAN written without its password (0x5AFE in the top half) at 0x{}: the write is ignored': 'POWMAN escrito sem a sua palavra-passe (0x5AFE na metade de cima) em 0x{1}: a escrita é ignorada',
  "SIO's FIFO to core 1 written: core 1 is not emulated, the word is lost": 'o FIFO do SIO para o núcleo 1 escrito: o núcleo 1 não é emulado, a palavra perde-se',
  "XIP_QMI: the flash's command 0x{} in direct mode is not emulated: it answers 0xFF, the flash is as it was": 'XIP_QMI: o comando 0x{1} da flash em modo direto não é emulado: responde 0xFF, a flash fica como estava',
  "SIO's doorbell to core 1 rung: core 1 is not emulated": 'a campainha (doorbell) do SIO para o núcleo 1 tocada: o núcleo 1 não é emulado',
  "SIO's {} not modelled yet: it reads 0 and ignores writes": 'SIO: {1} por modelar: lê-se 0 e as escritas são ignoradas',
  '{}: a character written with no baud rate (IBRD is 0): it is not sent': '{1}: um carácter escrito sem baud (IBRD a 0): não é enviado',
  "{}: UARTDR written with the transmitter off (UARTCR's UARTEN and TXE): the character is lost": '{1}: UARTDR escrito com o transmissor desligado (UARTEN e TXE de UARTCR): o carácter perde-se',
  '{}: UARTDR written with the transmit FIFO full: the character is lost': '{1}: UARTDR escrito com o FIFO de transmissão cheio: o carácter perde-se',
  "{}'s loopback (UARTCR's LBE) is not modelled": 'o loopback da {1} (LBE de UARTCR) não é modelado',
  // (the reboot's before the functions', whose {} would take it)
  "the boot ROM's reboot of type {} ({}) is not emulated: it returns BOOTROM_ERROR_NOT_PERMITTED": 'o reinício de tipo {1} ({2}) da ROM de arranque não é emulado: devolve BOOTROM_ERROR_NOT_PERMITTED',
  "the boot ROM's {} is not emulated: it returns BOOTROM_ERROR_NOT_PERMITTED": 'a função {1} da ROM de arranque não é emulada: devolve BOOTROM_ERROR_NOT_PERMITTED',
  "the boot ROM's otp_access: writing the OTP is not emulated (refused)": 'otp_access da ROM de arranque: a escrita na OTP não é emulada (recusada)',
  "{}: IC_TAR's general call and START BYTE (SPECIAL) are not modelled: its address is sent": '{1}: a chamada geral e o START BYTE de IC_TAR (SPECIAL) não são modelados: é enviado o seu endereço',
  "{}: 10-bit addresses (IC_CON's IC_10BITADDR_MASTER) are not modelled: its low 7 bits are sent": '{1}: os endereços de 10 bits (IC_10BITADDR_MASTER de IC_CON) não são modelados: são enviados os seus 7 bits de baixo',
  "{}: the slave mode (IC_CON's MASTER_MODE, SLAVE_DISABLE) is not modelled: it answers no master": '{1}: o modo periférico (MASTER_MODE e SLAVE_DISABLE de IC_CON) não é modelado: não responde a nenhum mestre',
  'the USB device has no CDC serial port (no CDC data interface with bulk endpoints)': 'o dispositivo USB não tem porta série CDC (nenhuma interface de dados CDC com endpoints bulk)',
  // packages/silinx-pic24/src: the PIC24
  '{}: I2CxTRN written while a byte is shifting (TBF): ignored': '{1}: I2CxTRN escrito enquanto um byte é deslocado (TBF): ignorado',
  '{}: UxTXREG written with its buffer full (UTXBF): the character is lost': '{1}: UxTXREG escrito com o seu buffer cheio (UTXBF): o carácter perde-se',
  'PC 0x{}: {}: the device resets': 'PC 0x{1}: {2}: o dispositivo faz reset',
  'PC 0x{}: {}: {} trap': 'PC 0x{1}: {2}: trap de {3}',
  // (a trap or a reset the program repeats: its count, #11038)
  'PC 0x{}: {}: the device resets ({} times so far)': 'PC 0x{1}: {2}: o dispositivo faz reset ({3} vezes até agora)',
  'PC 0x{}: {}: {} trap ({} times so far)': 'PC 0x{1}: {2}: trap de {3} ({4} vezes até agora)',
  'the watchdog timed out ({} ms): the device resets ({} times so far)': 'o watchdog esgotou o seu tempo ({1} ms): o dispositivo faz reset ({2} vezes até agora)',
  "CLRWDT before the watchdog's window ({} ms): the device resets ({} times so far)": 'CLRWDT antes da janela do watchdog ({1} ms): o dispositivo faz reset ({2} vezes até agora)',
  "PC 0x{}: {}: {} trap. Set {} to the variable's page first (1 for the RAM above 0x7FFF)": 'PC 0x{1}: {2}: trap de {3}. Põe primeiro em {4} a página da variável (1 para a RAM acima de 0x7FFF)',
  "PC 0x{}: {}: {} trap. Set {} to the variable's page first (1 for the RAM above 0x7FFF; in C, see the guide: Processor boards, C variables above 0x7FFF)": 'PC 0x{1}: {2}: trap de {3}. Põe primeiro em {4} a página da variável (1 para a RAM acima de 0x7FFF; em C, vê o guia: Processor boards, C variables above 0x7FFF)',
  'the watchdog timed out ({} ms): the device resets': 'o watchdog esgotou o seu tempo ({1} ms): o dispositivo faz reset',
  "CLRWDT before the watchdog's window ({} ms): the device resets": 'CLRWDT antes da janela do watchdog ({1} ms): o dispositivo faz reset',
  "{}'s clock (CLKSEL {}) is not emulated: the system clock is used": 'o relógio do {1} (CLKSEL {2}) não é emulado: é usado o relógio do sistema',
  "{}'s sync source (SYNC {}) is not emulated: its own period is used": 'a fonte de sincronismo do {1} (SYNC {2}) não é emulada: é usado o seu próprio período',
  "{}'s capture mode {} is reserved: no capture": 'o modo de captura {2} do {1} é reservado: sem captura',
  "{}'s mode {} ({}) is not emulated: no output": 'o modo {2} do {1} ({3}) não é emulado: sem saída',
  "{}'s output mode (OUTM {}) is not emulated: a single output steered to the enabled pins": 'o modo de saída do {1} (OUTM {2}) não é emulado: uma só saída levada aos pinos ativados',
  "{}'s sync source (SYNCSEL {}) is not emulated: free-running": 'a fonte de sincronismo do {1} (SYNCSEL {2}) não é emulada: conta livremente',
  "{}'s cascaded 32-bit mode (OC32) is not emulated: a 16-bit module": 'o modo de 32 bits em cascata do {1} (OC32) não é emulado: um módulo de 16 bits',
  "{}'s Trigger mode (OCTRIG) is not emulated: synchronised to its source": 'o modo Trigger do {1} (OCTRIG) não é emulado: sincronizado com a sua fonte',
  "{}'s center-aligned PWM (OCM 111) is not emulated: no output": 'o PWM alinhado ao centro do {1} (OCM 111) não é emulado: sem saída',
  "{}'s cascaded 32-bit mode (IC32) is not emulated: a 16-bit module": 'o modo de 32 bits em cascata do {1} (IC32) não é emulado: um módulo de 16 bits',
  "{}'s Trigger mode (ICTRIG) is not emulated: synchronised to its source": 'o modo Trigger do {1} (ICTRIG) não é emulado: sincronizado com a sua fonte',
  "the oscillator {} gives no clock (FOSC's POSCMD: the primary oscillator disabled)": 'o oscilador {1} não dá relógio (POSCMD de FOSC: o oscilador primário desativado)',
  "Fosc {} MHz, above the device's {} MHz": 'Fosc a {1} MHz, acima dos {2} MHz do dispositivo',
  "the oscillator's {} MHz is above the device's 32 MHz": 'os {1} MHz do oscilador estão acima dos 32 MHz do dispositivo',
  "OSWEN: clock switching is disabled (FOSC's FCKSM)": 'OSWEN: a troca de relógio está desativada (FCKSM de FOSC)',
  "an EDS access at 0x{} with the EPMP off (PMCON1's PMPEN, MODE 11): nothing there": 'um acesso ao EDS em 0x{1} com o EPMP desligado (PMPEN de PMCON1, MODE 11): não há lá nada',
  "DIV executed {} times, not 18 (as REPEAT #17's target): its result is the 18 iterations'": 'DIV executado {1} vezes, não 18 (como alvo de REPEAT #17): o seu resultado é o das 18 iterações',
  'an X prefetch at 0x{}, in the Y data space: it reads 0': 'uma leitura antecipada (prefetch) de X em 0x{1}, no espaço de dados Y: lê-se 0',
  'a Y prefetch at 0x{}, outside the Y data space: it reads 0': 'uma leitura antecipada (prefetch) de Y em 0x{1}, fora do espaço de dados Y: lê-se 0',
  'TBLWT to the configuration space: not allowed (table reads only)': 'TBLWT para o espaço de configuração: não permitido (só leituras de tabela)',
  "BOOTSWP: the dual partitions' swap is not emulated": 'BOOTSWP: a troca das partições duplas não é emulada',
  "a timer's external clock input (TECS 01, 11): not emulated, it counts nothing": 'a entrada de relógio externo de um temporizador (TECS 01, 11): não emulada, não conta nada',
  "a PPS register written while OSCCON's IOLOCK is set: unchanged": 'um registo do PPS escrito com o IOLOCK de OSCCON a 1: não muda',
  "{} is the JTAG port's {} while FICD's JTAGEN is on (an erased FICD): the program's output on it does not reach the pin (#pragma config JTAGEN = OFF)": '{1} é o {2} da porta JTAG com o JTAGEN de FICD ligado (um FICD apagado): a saída do programa não chega ao pino (#pragma config JTAGEN = OFF)',
  'the LCD is written with its power off ({} is not 1): the write is ignored': 'o LCD é escrito com a sua alimentação desligada ({1} não está a 1): a escrita é ignorada',
  'the LCD was written while busy (its busy flag set): the write is ignored': 'o LCD foi escrito enquanto estava ocupado (a sua flag busy a 1): a escrita é ignorada',
  "{} program word(s) beyond the flash's end (0x{}) ignored": '{1} palavra(s) de programa para lá do fim da flash (0x{2}) ignorada(s)',
  // the dsPIC33EP512MU810 (#5506, dspic/osc.js, adc.js, mu810.js)
  "CLKDIV's PLLPOST is 10, a reserved value": 'PLLPOST de CLKDIV é 10, um valor reservado',
  "the PLL's input after PLLPRE is {} MHz: the data sheet's range is 0.8 to 8 MHz": 'a entrada da PLL depois de PLLPRE é de {1} MHz: a gama da folha de dados é de 0.8 a 8 MHz',
  "the PLL's VCO is at {} MHz: the data sheet's range is 120 to 340 MHz": 'o VCO da PLL está a {1} MHz: a gama da folha de dados é de 120 a 340 MHz',
  'OSWEN: no direct switch between FRCPLL and PRIPLL, through the FRC first: the clock unchanged': 'OSWEN: não há troca direta entre FRCPLL e PRIPLL, passa-se primeiro pelo FRC: o relógio não muda',
  "a timer's external clock input (TCS with TxCK): not emulated, it counts nothing": 'a entrada de relógio externo de um temporizador (TCS com TxCK): não emulada, não conta nada',
  '{}: SPIxBUF written while its transmit buffer is full (SPITBF): the word is lost': '{1}: SPIxBUF escrito com o buffer de transmissão cheio (SPITBF): a palavra perde-se',
  "{}: the slave mode (SPIxCON1's MSTEN 0) is not emulated: it shifts nothing": '{1}: o modo periférico (MSTEN de SPIxCON1 a 0) não é emulado: não desloca nada',
  "{}: the framed modes (SPIxCON2's FRMEN) are not emulated: no frame pulse": '{1}: os modos com trama (FRMEN de SPIxCON2) não são emulados: sem impulso de trama',
  "{}: the enhanced buffer (SPIxCON2's SPIBEN) is not emulated: one word deep": '{1}: o buffer alargado (SPIBEN de SPIxCON2) não é emulado: uma só palavra',
  "{}'s SDA and SCL are on no pin of this package (FPOR's ALTI2C{}, 0 for the alternate ones): nothing answers": 'SDA e SCL do {1} não vão a nenhum pino deste encapsulamento (ALTI2C{2} de FPOR, 0 para os alternativos): nada responde',
  "the parallel port's slave modes (PMMODE's MODE 0x) are not emulated: it answers no master": 'os modos periféricos da porta paralela (MODE 0x de PMMODE) não são emulados: não responde a nenhum mestre',
  "the parallel port's multiplexed addresses (PMCON's ADRMUX) are not emulated: taken as on pins of their own": 'os endereços multiplexados da porta paralela (ADRMUX de PMCON) não são emulados: tomados como em pinos próprios',
  "the LCD takes nothing from the parallel port: its R/W is on PMRD and its E on PMWR, Master Mode 1 with both enabled and active high (PMMODE's MODE 11; PMCON's PTWREN, PTRDEN, WRSP and RDSP)": 'o LCD não recebe nada da porta paralela: o seu R/W está em PMRD e o seu E em PMWR, o Master Mode 1 com os dois ligados e ativos a 1 (MODE 11 de PMMODE; PTWREN, PTRDEN, WRSP e RDSP de PMCON)',
  "the LCD takes nothing from the parallel port: its RS is on PMA0, its R/W on PMRD and its E on PMWR, all enabled (PMCON4's PTEN0; PMCON3's PTRDEN and PTWREN), a direction and an enable, active high (PMCSxCF's SM, RDSP and WRSP)": 'o LCD não recebe nada da porta paralela: o seu RS está em PMA0, o seu R/W em PMRD e o seu E em PMWR, todos ligados (PTEN0 de PMCON4; PTRDEN e PTWREN de PMCON3), uma direção e uma ativação, ativas a 1 (SM, RDSP e WRSP de PMCSxCF)',
  "PMDIN1 used while the parallel port is busy (PMMODE's BUSY): no cycle": 'PMDIN1 usado com a porta paralela ocupada (BUSY de PMMODE): sem ciclo',
  "{}'s channels 1 to 3 (CHPS): not emulated, only channel 0 is converted": 'os canais 1 a 3 do {1} (CHPS): não emulados, só o canal 0 é convertido',
  "{}'s DMA (ADDMAEN): not emulated, its results go to the buffers": 'o DMA do {1} (ADDMAEN): não emulado, os seus resultados vão para os buffers',
  "{}'s PWM trigger (SSRC): not emulated, no conversion starts": 'o disparo do {1} pelo PWM (SSRC): não emulado, nenhuma conversão começa',
  // the PIC16F877A
  "the USART's synchronous modes (TXSTA's SYNC) are not emulated: {} and {} stay ports": 'os modos síncronos da USART (SYNC de TXSTA) não são emulados: {1} e {2} continuam portos',
  "Timer1's own crystal (T1CON's T1OSCEN) is not emulated: its clock is {}'s level, given from outside": 'o cristal próprio do Timer1 (T1OSCEN de T1CON) não é emulado: o seu relógio é o nível de {1}, dado de fora',
  "{} is {}'s in the configuration word: the program does not drive it": '{1} está reservado na palavra de configuração ({2}): o programa não o controla',
  'PC 0x{}: a ninth return address on the 8-level stack: the oldest one is overwritten': 'PC 0x{1}: um nono endereço de retorno na pilha de 8 níveis: o mais antigo é substituído',
  'PC 0x{}: a return with no return address on the stack': 'PC 0x{1}: um retorno sem endereço de retorno na pilha',
  'PC 0x{}: the program runs into erased program memory': 'PC 0x{1}: o programa entra em memória de programa apagada',
  'PC 0x{}: {} (0x{}): done as a NOP': 'PC 0x{1}: {2} (0x{3}): feito como um NOP',
  "the watchdog timed out: the device resets (CLRWDT in the program's loop, or WDTEN off in its configuration word)": 'o watchdog esgotou o seu tempo: o dispositivo faz reset (CLRWDT no ciclo do programa, ou WDTEN desligado na sua palavra de configuração)',
  'TXREG written before the USART took its last word (TXIF 0): that word is lost': 'TXREG escrito antes de a USART levar a sua última palavra (TXIF 0): essa palavra perde-se',
  'the USART received a third word with two unread in RCREG: it is lost, and nothing more is received until CREN is cleared (OERR)': 'a USART recebeu uma terceira palavra com duas por ler em RCREG: perde-se, e não recebe mais nada até CREN ser posto a 0 (OERR)',
  "ADCON0's GO set with the A/D converter off (ADON 0): no conversion": 'GO de ADCON0 posto a 1 com o conversor A/D desligado (ADON a 0): nenhuma conversão',
  "the A/D converter's clock is too fast: TAD {} us (Fosc / {}), 1.6 us at least": 'o relógio do conversor A/D é rápido demais: TAD de {1} us (Fosc / {2}), no mínimo 1.6 us',
  'an A/D conversion of {} {} us after its channel was selected: it needs {} us at least to acquire it': 'uma conversão A/D de {1} {2} us depois de escolhido o seu canal: precisa de pelo menos {3} us para o adquirir',
  "the A/D converter's reference is {} V: 2 V at least": 'a referência do conversor A/D é de {1} V: no mínimo 2 V',
  'the MSSP as {} (SSPM {}) is not emulated: RC3, RC4 and RC5 stay ports': 'o MSSP como {1} (SSPM {2}) não é emulado: RC3, RC4 e RC5 continuam portos',
  "SSPCON2's events written before the MSSP's last one ended (SSPIF): not taken": 'eventos de SSPCON2 escritos antes de o último do MSSP acabar (SSPIF): não são aceites',
  "SSPBUF written before the MSSP's last event ended (SSPIF): not sent (WCOL)": 'SSPBUF escrito antes de o último evento do MSSP acabar (SSPIF): não é enviado (WCOL)',
  "RC3 (SCL) and RC4 (SDA) must be inputs in TRISC for the MSSP's I2C": 'RC3 (SCL) e RC4 (SDA) têm de ser entradas em TRISC para o I2C do MSSP',
  'an I2C bus collision (BCLIF): {}; is each line pulled up?': 'uma colisão no barramento I2C (BCLIF): {1}; cada linha tem a sua resistência de pull-up?',
  'the MSSP received a byte with the last one unread in SSPBUF: it is lost (SSPOV)': 'o MSSP recebeu um byte com o último por ler em SSPBUF: perde-se (SSPOV)',
  "CCP{}'s PWM on more than one output (P1M {}) is not emulated: its pins stay ports": 'o PWM do CCP{1} em mais de uma saída (P1M {2}) não é emulado: os seus pinos continuam portos',
  'CCP{} in {} mode (CCP{}M {}) is not emulated: {} stays a port': 'o modo {2} do CCP{1} (CCP{3}M {4}) não é emulado: {5} continua um porto',
  "CCP{}'s PWM runs with {} an input in {}: the pin does not show it": 'o PWM do CCP{1} corre com {2} como entrada em {3}: o pino não o mostra',
  "{} program word(s) wider than 14 bits: is the .hex another family's?": '{1} palavra(s) de programa com mais de 14 bits: o .hex é de outra família?',
  "{} word(s) outside the {}'s memories ignored": '{1} palavra(s) fora das memórias do {2} ignorada(s)',
  'no configuration word ({}) in the .hex: the erased one is used (the RC oscillator, the watchdog on, {} kept for low-voltage programming)': 'nenhuma palavra de configuração ({1}) no .hex: é usada a apagada (o oscilador RC, o watchdog ligado, {2} reservado para a programação de baixa tensão)',
  // packages/silinx-pic24/src/pic32 (#5506)
  'exception: {}': 'exceção: {1}',
  'the exception handler at 0x{} raises an exception at its first instruction: the program goes no further': 'o tratamento de exceções em 0x{1} levanta uma exceção na sua primeira instrução: o programa não avança mais',
  "no exception, as BMXCON's {} is 0: {}": 'sem exceção, porque o {1} do BMXCON está a 0: {2}',
  'a branch or jump in the delay slot of another: what the device does is not defined': 'um salto no delay slot de outro: o que o dispositivo faz não está definido',
  'a division by zero: the result in HI and LO is not defined': 'uma divisão por zero: o resultado em HI e LO não está definido',
  "coprocessor 0's register {}, select {}, is not there or not emulated: it reads 0 and ignores writes": 'o registo {1}, select {2}, do coprocessador 0 não existe ou não é emulado: lê-se 0 e ignora as escritas',
  "Status's RE bit, the bytes reversed in user mode, is not emulated": 'o bit RE de Status, os bytes invertidos no modo de utilizador, não é emulado',
  'the peripheral register at {} is not emulated: it reads 0 and ignores writes': 'o registo de periférico em {1} não é emulado: lê-se 0 e ignora as escritas',
  "{} is the JTAG port's {} until DDPCON's JTAGEN is cleared: the port does not drive it": '{1} é o {2} da porta JTAG até JTAGEN de DDPCON ser posto a 0: o porto não o controla',
  'OSCCON, OSCTUN or RSWRST is written with the system locked: ignored (SYSKEY is given 0xAA996655, then 0x556699AA, first)': 'OSCCON, OSCTUN ou RSWRST escrito com o sistema bloqueado: ignorado (primeiro escreve-se em SYSKEY 0xAA996655 e depois 0x556699AA)',
  "the configuration's oscillator, the {}, has no crystal or is off (POSCMOD): the chip runs from the FRC here": 'o oscilador da configuração, o {1}, não tem cristal ou está desligado (POSCMOD): aqui o chip corre com o FRC',
  "the PLL's input is {} (FPLLIDIV): the data sheet asks for 4 to 5 MHz": 'a entrada da PLL é de {1} (FPLLIDIV): a folha de dados pede de 4 a 5 MHz',
  "the system clock is {}: the chip's most is 80 MHz": 'o relógio do sistema é de {1}: o máximo do chip é 80 MHz',
  "OSCCON's PLLMULT or PLLODIV is changed with the PLL in use: it takes them at the next switch to it": 'PLLMULT ou PLLODIV de OSCCON mudado com a PLL em uso: só valem na próxima mudança para ela',
  "OSCCON's OSWEN is set with the clock switching off (FCKSM): the clock stays": 'OSWEN de OSCCON posto a 1 com a mudança de relógio desligada (FCKSM): o relógio fica como está',
  "OSCCON's OSWEN is set with the clock locked (CLKLOCK): the clock stays": 'OSWEN de OSCCON posto a 1 com o relógio bloqueado (CLKLOCK): o relógio fica como está',
  'a switch from the PLL to the PLL: the chip does not do it, through another source first': 'uma mudança da PLL para a PLL: o chip não a faz, passa-se primeiro por outra fonte',
  'a switch to the {}, which has no crystal or is off (POSCMOD): it never ends, OSWEN stays set': 'uma mudança para o {1}, que não tem cristal ou está desligado (POSCMOD): nunca acaba, OSWEN fica a 1',
  "the A/D converter's clock period (ADCS) is {} ns: the data sheet asks for 65 ns at least": 'o período do relógio do conversor A/D (ADCS) é de {1} ns: a folha de dados pede no mínimo 65 ns',
  "the watchdog's {} ms have passed: it wakes the program": 'passaram os {1} ms do watchdog: acorda o programa',
  "the watchdog's {} ms have passed: a reset": 'passaram os {1} ms do watchdog: um reset',
  "the parallel port's slave modes (PMMODE's MODE 0 and 1) are not emulated: it does nothing": 'os modos escravo da porta paralela (MODE 0 e 1 de PMMODE) não são emulados: ela não faz nada',
  "PMDIN is written with the parallel port busy (PMMODE's BUSY): ignored, the data is lost": 'PMDIN escrito com a porta paralela ocupada (BUSY de PMMODE): ignorado, os dados perdem-se',
  "{}: the framed mode (FRMEN) is not emulated: it works without its frame's pulse": '{1}: o modo com trama (FRMEN) não é emulado: funciona sem o impulso da trama',
  '{}: {} is written with a word still waiting (SPITBE 0): the new one is lost': '{1}: {2} escrito com uma palavra ainda à espera (SPITBE 0): a nova perde-se',
  '{}: IREN, its infrared coder, is not emulated': '{1}: IREN, o seu codificador de infravermelhos, não é emulado',
  '{}: ABAUD, its measure of the bauds, is not emulated': '{1}: ABAUD, a sua medida dos bauds, não é emulado',
  "{}: RTSMD, RTS's simplex mode, is not emulated": '{1}: RTSMD, o modo simplex de RTS, não é emulado',
  '{}: ADM_EN, its automatic address detection, is not emulated': '{1}: ADM_EN, a sua deteção automática do endereço, não é emulado',
  '{}: {} is written with its buffer full (UTXBF): the character is lost': '{1}: {2} escrito com o seu buffer cheio (UTXBF): o carácter perde-se',
  'no {} in the .hex: the erased configuration is used there': '{1} não está no .hex: é usada aí a configuração apagada',
  'no program at 0x{}, where the {} starts': 'nenhum programa em 0x{1}, onde o {2} arranca',
  // the PIC16F62XA's comparators and EEPROM, the PICDEM 4 (#10068)
  "the voltage reference on RA2 ({}'s {}) is not shown outside the device: RA2 has no output": 'a tensão de referência em RA2 ({2} de {1}) não é mostrada fora do dispositivo: RA2 não tem saída',
  // the PIC12F675's and PIC12F629's (#10068)
  'no configuration word ({}) in the .hex: the erased one is used (the RC oscillator, the watchdog on)': 'nenhuma palavra de configuração ({1}) no .hex: é usada a apagada (o oscilador RC, o watchdog ligado)',
  // the PIC16F88's (#10068)
  "the {}'s A/D converter has no channel {}: it converts 0 V here": 'o conversor A/D do {1} não tem canal {2}: aqui converte 0 V',
  "OSCCON's SCS 01 (Timer1's oscillator as the device's clock) is not emulated: the clock stays the configuration word's": 'SCS 01 de OSCCON (o oscilador do Timer1 como relógio do dispositivo) não é emulado: o relógio continua o da palavra de configuração',
  "OSCCON's SCS 11 is reserved: the clock stays the configuration word's": 'SCS 11 de OSCCON é reservado: o relógio continua o da palavra de configuração',
  "EECON1's WR set with WREN 0: the EEPROM is not written": 'WR de EECON1 posto a 1 com WREN a 0: a EEPROM não é escrita',
  "EECON1's WR set without 55h and AAh written to EECON2 right before it, with no interrupt between: the EEPROM is not written": 'WR de EECON1 posto a 1 sem 55h e AAh escritos em EECON2 imediatamente antes, sem uma interrupção no meio: a EEPROM não é escrita',
  "EEADR 0x{} is past the {}'s {} bytes of EEPROM: it reads as 0 and is not written": 'EEADR 0x{1} está para lá dos {3} bytes de EEPROM do {2}: lê-se 0 e não é escrita',
  "the configuration word's oscillator is {}, which needs {}: the PICDEM 4 has none as it comes, and the real one would not run": 'o oscilador da palavra de configuração é {1}, que precisa de {2}: a PICDEM 4 não o traz de origem, e a real não correria',
  "the configuration word's oscillator is RC, which needs the jumper J14 on: the real PICDEM 4 would not run": 'o oscilador da palavra de configuração é RC, que precisa do jumper J14 posto: a PICDEM 4 real não correria',
  // the PIC18F452
  "PC 0x{}: the instruction's second word, 0x{}, does not start with 1111": 'PC 0x{1}: a segunda palavra da instrução, 0x{2}, não começa por 1111',
  'PC 0x{}: the 31-level stack is full: the device is reset (STVREN)': 'PC 0x{1}: a pilha de 31 níveis está cheia: o dispositivo faz reset (STVREN)',
  'PC 0x{}: the 31-level stack is full: the return address is lost': 'PC 0x{1}: a pilha de 31 níveis está cheia: o endereço de retorno perde-se',
  'PC 0x{}: a return with nothing on the stack: the device is reset (STVREN)': 'PC 0x{1}: um retorno com a pilha vazia: o dispositivo faz reset (STVREN)',
  'PC 0x{}: a return with nothing on the stack: to address 0': 'PC 0x{1}: um retorno com a pilha vazia: para o endereço 0',
  "PC 0x{}: the program runs past the {}'s program memory": 'PC 0x{1}: o programa passa para lá do fim da memória de programa do {2}',
  'PC 0x{}: MOVFF cannot write PCL, TOSU, TOSH or TOSL: nothing is written': 'PC 0x{1}: MOVFF não pode escrever PCL, TOSU, TOSH nem TOSL: nada é escrito',
  'PC 0x{}: MOVFF writes an interrupt control register with the interrupts enabled: the device may misbehave (DS39564C section 8.0)': 'PC 0x{1}: MOVFF escreve um registo de controlo das interrupções com as interrupções ligadas: o dispositivo pode comportar-se mal (DS39564C secção 8.0)',
  "{} byte(s) outside the {}'s memories ignored": '{1} byte(s) fora das memórias do {2} ignorado(s)',
  "{} is {}'s in the configuration: the program does not drive it": '{1} está reservado na configuração ({2}): o programa não o controla',
  "CCP{}CON's CCP{}M {} is reserved: the module does nothing": 'CCP{2}M {3} de CCP{1}CON é reservado: o módulo não faz nada',
  'the PLL (HS with PLL in the configuration) takes a crystal of 4 to 10 MHz, not {} MHz': 'a PLL (HS com PLL na configuração) aceita um cristal de 4 a 10 MHz, não de {1} MHz',
  "the low-voltage detect (LVDCON's LVDEN) is not emulated: LVDIF stays 0": 'a deteção de baixa tensão (LVDEN de LVDCON) não é emulada: LVDIF fica a 0',
  "OSCCON's SCS switches the clock to Timer1's oscillator, which has no crystal: the device would stop; its clock stays the main one here": 'SCS de OSCCON muda o relógio para o oscilador do Timer1, que não tem cristal: o dispositivo pararia; aqui o seu relógio continua a ser o principal',
  "{} written while the EEPROM is being written (EECON1's WR 1): it keeps its value": '{1} escrito enquanto a EEPROM está a ser escrita (WR de EECON1 a 1): mantém o seu valor',
  "EECON1's WR set with WREN 0: the program memory is not written": 'WR de EECON1 posto a 1 com WREN a 0: a memória de programa não é escrita',
  "EECON1's WR set without 55h and AAh written to EECON2 right before it, with no interrupt between: the program memory is not written": 'WR de EECON1 posto a 1 sem 55h e AAh escritos em EECON2 imediatamente antes, sem uma interrupção no meio: a memória de programa não é escrita',
  "the configuration registers written by the program (EECON1's CFGS) are not emulated: nothing is written": 'a escrita dos registos de configuração pelo programa (CFGS de EECON1) não é emulada: nada é escrito',
  "a write at {}, past the {}'s program memory: nothing is written": 'uma escrita em {1}, para lá do fim da memória de programa do {2}: nada é escrito',
  'a write at {}, in a block of the program memory that the configuration protects (WRT): nothing is written': 'uma escrita em {1}, num bloco da memória de programa que a configuração protege (WRT): nada é escrito',
  "the watchdog timed out: the device resets (CLRWDT in the program's loop, or the watchdog off: WDTEN in its configuration, SWDTEN)": 'o watchdog esgotou o seu tempo: o dispositivo faz reset (CLRWDT no ciclo do programa, ou o watchdog desligado: WDTEN na sua configuração, SWDTEN)',
  'no configuration bytes (0x300000) in the .hex: the unprogrammed ones are used (the RC oscillator, the watchdog on, RB5 kept for low-voltage programming)': 'nenhum byte de configuração (0x300000) no .hex: são usados os não programados (o oscilador RC, o watchdog ligado, RB5 reservado para a programação de baixa tensão)',
  // packages/silinx-msp430/src
  'reset: {}': 'reset: {1}',
  '{} has no bit clock (its clock {} stopped): its START waits': '{1} não tem relógio de bit (o seu relógio {2} parado): o seu START espera',
  "{}'s 10-bit slave addresses (UCSLA10) are not emulated: its address sent as 7 bits": 'os endereços de periférico de 10 bits da {1} (UCSLA10) não são emulados: o seu endereço enviado com 7 bits',
  '{} drives the I²C bus, but {} is not its {} (its PxSEL bits): the bus does not see it': '{1} controla o barramento I²C, mas {2} não é o seu {3} (os seus bits PxSEL): o barramento não o vê',
  '{} as an I²C slave (UCMST 0) is not emulated: it neither answers nor drives the bus': '{1} como periférico I²C (UCMST 0) não é emulada: não responde nem controla o barramento',
  'a write to vacant memory at 0x{}, lost': 'uma escrita em memória inexistente em 0x{1}, perdida',
  "a write to the BSL's ROM at 0x{}, lost": 'uma escrita na ROM do BSL em 0x{1}, perdida',
  'a write to the flash at 0x{} by the CPU, lost (the flash controller writes it)': 'uma escrita da CPU na flash em 0x{1}, perdida (é o controlador da flash que a escreve)',
  "a write to the {} FRAM at 0x{} while SYSCFG0's {} protects it, lost": 'uma escrita na FRAM de {1} em 0x{2} com {3} de SYSCFG0 a protegê-la, perdida',
  "{}'s sequence modes (CONSEQ {}) are not modelled: one channel converted": 'os modos de sequência do {1} (CONSEQ {2}) não são modelados: um só canal convertido',
  "the pins are not driven: PM5CTL0's LOCKLPM5 is still set (the program clears it after configuring them, PM5CTL0 &= ~LOCKLPM5)": 'os pinos não têm nenhum nível: LOCKLPM5 de PM5CTL0 ainda está a 1 (o programa põe-no a 0 depois de os configurar, PM5CTL0 &= ~LOCKLPM5)',
  '{} transmits with no baud rate (UCBRx 0, or its clock {} stopped): the character waits': '{1} transmite sem baud (UCBRx 0, ou o seu relógio {2} parado): o carácter espera',
  '{} transmitted {}, but {} is not its {} (its PxSEL bits): the character is lost': '{1} transmitiu {2}, mas {3} não é o seu {4} (os seus bits PxSEL): o carácter perde-se',
  '{} received {} while held in reset (UCSWRST): lost': '{1} recebeu {2} enquanto mantida em reset (UCSWRST): perdido',
  '{} received {}, but {} is not its {} (its PxSEL bits): lost': '{1} recebeu {2}, mas {3} não é o seu {4} (os seus bits PxSEL): perdido',
  'SYSCFG0 written with no password ({}), lost': 'SYSCFG0 escrito sem palavra-passe ({1}), perdido',
  '{} shifts a byte, but {} is not its {} (its PxSEL bits): the byte is not on the pin': '{1} desloca um byte, mas {2} não é o seu {3} (os seus bits PxSEL): o byte não está no pino',
  '{} transmits with no bit clock (its clock {} stopped): the byte waits': '{1} transmite sem relógio de bit (o seu relógio {2} parado): o byte espera',
  '{} as an SPI slave (UCMST 0) is not emulated: the byte written to its TXBUF is lost': '{1} como periférico SPI (UCMST 0) não é emulada: o byte escrito no seu TXBUF perde-se',
  "{}'s 4-pin SPI (UCMODEx {}): its STE pin is not emulated, the transfer runs as in 3-pin mode": 'o SPI de 4 pinos da {1} (UCMODEx {2}): o seu pino STE não é emulado, a transferência corre como no modo de 3 pinos',
  "ACLK has no clock: LFXT1 is in its crystal's mode (BCSCTL3's LFXT1S 0) and no crystal is connected (the VLO: LFXT1S_2)": 'ACLK não tem relógio: LFXT1 está no modo do seu cristal (LFXT1S de BCSCTL3 a 0) e nenhum cristal está ligado (o VLO: LFXT1S_2)',
  "MPY32's saturation and fractional modes (MPYSAT, MPYFRAC) are not modelled: the plain product taken": 'os modos de saturação e fracionário do MPY32 (MPYSAT, MPYFRAC) não são modelados: fica o produto simples',
  "{}'s clock TASSEL {} (TACLK or INCLK, an outside clock) is not modelled: the timer stays still": 'o relógio TASSEL {2} do {1} (TACLK ou INCLK, um relógio de fora) não é modelado: o temporizador fica parado',
  'a flash access violation (ACCVIFG): {}': 'uma violação de acesso à flash (ACCVIFG): {1}',
  'the flash timing generator has no clock (FSSELx {} stopped): the operation fails (FAIL)': 'o gerador de tempos da flash não tem relógio (FSSELx {1} parado): a operação falha (FAIL)',
  "the flash timing generator runs at {} kHz, outside 257 to 476 kHz (FCTL2's FSSELx and FNx): a real device's write or erase is unreliable then": 'o gerador de tempos da flash corre a {1} kHz, fora de 257 a 476 kHz (FSSELx e FNx de FCTL2): num dispositivo real, a escrita ou o apagamento não são então fiáveis',
  "a flash write sets a 0 bit to 1 at {}: only an erase does (the bits written are ANDed with the flash's)": 'uma escrita na flash põe a 1 um bit a 0 em {1}: só um apagamento o faz (faz-se o AND dos bits escritos com os da flash)',
  'the flash word at {} is written more than twice between erasures (SLAU144 §7.3.3: it may be damaged)': 'a palavra da flash em {1} é escrita mais de duas vezes entre apagamentos (SLAU144 §7.3.3: pode ficar danificada)',
  "a segment erase of the information memory's segment A ({}) while LOCKA protects it: not erased": 'um apagamento do segmento A da memória de informação ({1}) com LOCKA a protegê-lo: não apagado',
  'a block write goes past its 64-byte block ({}): each block is written by a block write of its own': 'uma escrita em bloco passa do seu bloco de 64 bytes ({1}): cada bloco é escrito por uma escrita em bloco própria',
  "a write to the information memory's segment A ({}) while LOCKA protects it: lost": 'uma escrita no segmento A da memória de informação ({1}) com LOCKA a protegê-lo: perdida',
  'a flash operation stopped by EMEX: its result is unpredictable on a device (the flash left as it was)': 'uma operação da flash parada por EMEX: o seu resultado é imprevisível num dispositivo (a flash fica como estava)',
  // silinx-riscv: an ESP32-C3 (#9232)
  'the chip was reset: {}': 'o chip foi reiniciado: {1}',
  'stopped: the exception handler at {} raises an exception at its first instruction ({})': 'parado: a rotina de exceção em {1} levanta uma exceção na sua primeira instrução ({2})',
  "instruction access fault: the instruction's second half, at {}, is in no memory, at {}": 'falha de acesso a uma instrução: a segunda metade da instrução, em {1}, não está em nenhuma memória, em {2}',
  'instruction access fault: {}, at {}': 'falha de acesso a uma instrução: {1}, em {2}',
  'load access fault: {}, at {}': 'falha de acesso numa leitura: {1}, em {2}',
  'store access fault: {}, at {}': 'falha de acesso numa escrita: {1}, em {2}',
  'illegal instruction {} ({}), at {}': 'instrução ilegal {1} ({2}), em {3}',
  'illegal instruction {}, at {}': 'instrução ilegal {1}, em {2}',
  'misaligned load of {} bytes at {}, at {}': 'leitura desalinhada de {1} bytes em {2}, em {3}',
  'misaligned store of {} bytes at {}, at {}': 'escrita desalinhada de {1} bytes em {2}, em {3}',
  'misaligned {} at {}, at {}': '{1} desalinhado em {2}, em {3}',
  "the chip's ROM is not in the emulator: it reads 0": 'a ROM do chip não está no emulador: lê-se 0',
  'mpcer: the load hazards, the jump hazards and the idle cycles are not modelled: not counted': 'mpcer: os conflitos (hazards) das leituras e dos saltos e os ciclos parados não são modelados: não se contam',
  '{}: the physical memory protection is not modelled: it has no effect': '{1}: a proteção da memória física não é modelada: não tem efeito',
  '{}: the triggers are not modelled: it has no effect': '{1}: os triggers não são modelados: não tem efeito',
  '{}: the output signal {} is of a peripheral that is not modelled: it drives nothing': '{1}: o sinal de saída {2} é de um periférico que não é modelado: não põe nada no pino',
  "{}: the IO MUX's function {} is not modelled: it drives nothing": '{1}: a função {2} do IO MUX não é modelada: não põe nada no pino',
  'the clock of {} stopped (SYSTEM_PERIP_CLK_EN0): it is modelled as running': 'relógio parado (SYSTEM_PERIP_CLK_EN0): {1}; no modelo continua a andar',
  "{}'s general-purpose timer is not modelled: it does not count": 'o temporizador de uso geral de {1} não é modelado: não conta',
  '{}: a byte to send with no clock (UART_CLK_CONF, UART_CLKDIV): it waits': '{1}: um byte para enviar sem relógio (UART_CLK_CONF, UART_CLKDIV): fica à espera',
  '{}: a byte written with its TX FIFO full: it is lost': '{1}: um byte escrito com o seu FIFO TX cheio: perde-se',
  '{}: UART_REG_UPDATE set with UART_UPDATE_CTRL not cleared before: the chip may not take the new settings': '{1}: UART_REG_UPDATE posto a 1 sem UART_UPDATE_CTRL a 0 antes: o chip pode não aceitar a nova configuração',
  '{}: the break sent is not modelled': '{1}: o break enviado não é modelado',
  '{}: the hardware flow control is not modelled': '{1}: o controlo de fluxo por hardware não é modelado',
  '{}: the software flow control is not modelled': '{1}: o controlo de fluxo por software não é modelado',
  "{}: the baud rate's detection is not modelled": '{1}: a deteção do baud rate não é modelada',
  '{}: IrDA is not modelled': '{1}: o IrDA não é modelado',
  '{}: RS485 is not modelled': '{1}: o RS485 não é modelado',
};
const WARNING_PARTS = {
  // the words put in
  read: 'lido', written: 'escrito', 'no clock': 'um relógio que não existe', 'it reads 0': 'lê-se 0', 'the write is lost': 'a escrita perde-se', ', the write ignored': ', a escrita ignorada',
  "RCC->CFGR's ADCPRE": 'ADCPRE de RCC->CFGR', "ADC->CCR's ADCPRE": 'ADCPRE de ADC->CCR',
  'JTAG or HSTX': 'JTAG ou HSTX', 'a clock or trace': 'de relógio ou trace',
  interpolators: 'os interpoladores', 'TMDS encoder': 'o codificador TMDS', 'RISC-V platform timer (MTIME) and soft IRQs': 'o temporizador da plataforma RISC-V (MTIME) e as IRQs por software', 'register at 0x{}': 'o registo em 0x{1}',
  'a RAM image': 'uma imagem na RAM', 'a flash update': 'uma atualização da flash', other: 'outro',
  'center-aligned PWM': 'PWM alinhado ao centro', 'variable frequency': 'frequência variável', 'external input': 'entrada externa',
  'low-voltage programming (LVP)': 'programação de baixa tensão (LVP)', 'the in-circuit debugger': 'o depurador no circuito (ICD)',
  'a crystal (Y3)': 'um cristal (Y3)', 'an oscillator (Y1)': 'um oscilador (Y1)',
  program: 'programa', information: 'informação',
  // a Cortex-M's faults and lockups
  '{} at {} with a priority that cannot preempt': '{1} em {2} com uma prioridade que não pode interromper',
  'BKPT #{} with no debugger': 'BKPT #{1} sem depurador',
  'a fault where a HardFault cannot be taken ({})': 'uma falha onde não se pode entrar num HardFault ({1})',
  "stacking for {} at {}, under the stack's limit {} (a stack overflow)": 'ao empilhar para {1} em {2}, abaixo do limite da pilha {3} (a pilha transbordou)',
  'stacking for {} failed: {} (a stack overflow?)': 'falhou o empilhamento para {1}: {2} (a pilha transbordou?)',
  'unstacking failed: {}': 'falhou o desempilhamento: {1}',
  "{}'s vector at {} unreadable": 'o vetor de {1} em {2} não se consegue ler',
  'exception return with EXC_RETURN {}': 'retorno de exceção com EXC_RETURN {1}',
  'no vector table at address 0 ({})': 'nenhuma tabela de vetores no endereço 0 ({1})',
  'stack overflow: the SP to {}, under its limit {} ({})': 'a pilha transbordou: o SP para {1}, abaixo do seu limite {2} ({3})',
  'unaligned access at {}': 'acesso desalinhado em {1}',
  'instruction at {} in the ARM state (an address with bit 0 clear)': 'instrução em {1} no estado ARM (um endereço com o bit 0 a 0)',
  'instruction fetch at {}, an execute-never region': 'leitura de instrução em {1}, uma região que não se executa',
  'division by zero at 0x{}': 'divisão por zero em 0x{1}',
  '{} to {}: a call into the Non-secure state, which is not emulated': '{1} para {2}: uma chamada para o estado Non-secure, que não é emulado',
  "no bootable image in the flash (no PICOBIN block with an IMAGE_DEF in its first 4 KB): the boot ROM would wait in BOOTSEL mode, which is not emulated": 'nenhuma imagem de arranque na flash (nenhum bloco PICOBIN com um IMAGE_DEF nos seus primeiros 4 KB): a ROM de arranque esperaria no modo BOOTSEL, que não é emulado',
  "the flash's image is {} (IMAGE_TYPE {} at {}): the boot ROM does not launch it": 'a imagem da flash {1} (IMAGE_TYPE {2} em {3}): a ROM de arranque não a lança',
  'not an executable': 'não é um executável', 'a Non-secure executable': 'é um executável Non-secure', 'not for the Arm cores': 'não é para os núcleos Arm',
  'undefined instruction {}': 'instrução indefinida {1}',
  'a coprocessor instruction with CP{} off (SCB->CPACR) 0x{} 0x{}': 'uma instrução de coprocessador com CP{1} desligado (SCB->CPACR) 0x{2} 0x{3}',
  'an instruction CP{} has not 0x{} 0x{}': 'uma instrução que o CP{1} não tem 0x{2} 0x{3}',
  "a coprocessor instruction (no coprocessor but the FPU's CP10 and CP11) 0x{} 0x{}": 'uma instrução de coprocessador (não há coprocessadores além de CP10 e CP11 da FPU) 0x{1} 0x{2}',
  'a floating-point instruction, but the {} has no FPU 0x{} 0x{}': 'uma instrução de vírgula flutuante, mas o {1} não tem FPU 0x{2} 0x{3}', core: 'núcleo',
  "a floating-point instruction with the FPU off (SCB->CPACR's CP10 and CP11) 0x{} 0x{}": 'uma instrução de vírgula flutuante com a FPU desligada (CP10 e CP11 de SCB->CPACR) 0x{1} 0x{2}',
  'a double-precision instruction (the {}-SP has single precision only) 0x{} 0x{}': 'uma instrução de precisão dupla (a {1}-SP só tem precisão simples) 0x{2} 0x{3}',
  'a floating-point transfer not of the FPv4-SP 0x{} 0x{}': 'uma transferência de vírgula flutuante que a FPv4-SP não tem 0x{1} 0x{2}',
  "a DSP instruction, the Cortex-M4's (none on the Cortex-M3) 0x{} 0x{}": 'uma instrução DSP, do Cortex-M4 (o Cortex-M3 não as tem) 0x{1} 0x{2}',
  // a bus error, inside a fault or a lockup: its access, then why
  'bus error: {}': 'erro de barramento: {1}',
  'read of 0x{}: {}': 'leitura de 0x{1}: {2}', 'write to 0x{}: {}': 'escrita em 0x{1}: {2}',
  'no memory or device there': 'não há aí memória nem dispositivo', 'past the end of {}': 'para lá do fim de {1}', '{} is read-only': '{1} é só de leitura', 'no memory there to load': 'não há aí memória para carregar',
  'the System Control Space is privileged': 'o System Control Space é privilegiado',
  "the flash is written only with FLASH->CR's PG set (the FPEC unlocked)": 'a flash só se escreve com o PG de FLASH->CR a 1 (o FPEC desbloqueado)',
  // an ESP32-C3's resets, exceptions and memories (its illegal instruction before a PIC24's, a pattern that takes it too)
  "the RTC's watchdog was not fed": 'o watchdog do RTC não foi alimentado', 'the super watchdog was not fed': 'o super watchdog não foi alimentado',
  "{}'s watchdog was not fed": 'o watchdog de {1} não foi alimentado',
  "instruction access fault: the instruction's second half, at {}, is in no memory": 'falha de acesso a uma instrução: a segunda metade da instrução, em {1}, não está em nenhuma memória',
  'instruction access fault: {}': 'falha de acesso a uma instrução: {1}', 'load access fault: {}': 'falha de acesso numa leitura: {1}', 'store access fault: {}': 'falha de acesso numa escrita: {1}',
  'illegal instruction {} ({})': 'instrução ilegal {1} ({2})', 'no CSR {}': 'não há o CSR {1}', '{} in user mode': '{1} no modo de utilizador',
  'no memory there': 'não há memória aí', '{} holds no program': 'sem programa: {1}', '{} gives aligned words only': '{1} só dá palavras alinhadas',
  'the SRAM': 'a SRAM', 'the SRAM 0': 'a SRAM 0', 'the RTC memory': 'a memória do RTC', "the chip's ROM": 'a ROM do chip',
  'past the end of the SRAM': 'para lá do fim da SRAM', 'past the end of the SRAM 0': 'para lá do fim da SRAM 0', 'past the end of the RTC memory': 'para lá do fim da memória do RTC',
  // its peripherals that are not modelled, and others by their names
  'the radio': 'o rádio', 'the eFuse controller': 'o controlador das eFuses', "the RTC's I2C": 'o I2C do RTC', 'the LED PWM': 'o PWM dos LEDs', 'the digital signature': 'a assinatura digital',
  'the DMA': 'o DMA', 'the ADC': 'o ADC', 'the USB serial port': 'a porta série USB', 'the permission control': 'o controlo de permissões', 'the cache': 'a cache',
  'the flash encryption': 'a cifra da flash', 'the debug assistant': 'o assistente de depuração', 'the dedicated GPIO': 'o GPIO dedicado', 'the world controller': 'o controlador dos mundos (World Controller)',
  'the system timer': 'o temporizador do sistema', 'the IO MUX': 'o IO MUX', 'the interrupt matrix': 'a matriz de interrupções',
  // a PIC24's resets and traps; a PIC16's opcodes
  'illegal instruction 0x{}': 'instrução ilegal 0x{1}',
  'W{} used as an address pointer before it was written': 'W{1} usado como ponteiro de endereço antes de ser escrito',
  'BREAK with no debugger attached': 'BREAK sem depurador ligado',
  'the stack pointer at 0x{} (SPLIM 0x{})': 'o ponteiro da pilha em 0x{1} (SPLIM 0x{2})',
  'a word read at the odd address 0x{}': 'uma leitura de palavra no endereço ímpar 0x{1}',
  'a word write at the odd address 0x{}': 'uma escrita de palavra no endereço ímpar 0x{1}',
  'a read at 0x{}, above 0x7FFF, with DSRPAG 0': 'uma leitura em 0x{1}, acima de 0x7FFF, com DSRPAG 0',
  'a write at 0x{}, above 0x7FFF, with DSWPAG 0': 'uma escrita em 0x{1}, acima de 0x7FFF, com DSWPAG 0',
  'an instruction fetched at 0x{}, outside the program memory': 'uma instrução lida em 0x{1}, fora da memória de programa',
  'a divide by zero': 'uma divisão por zero',
  // (a dsPIC33's, #5506)
  'accumulator {} overflowed into its guard bits': 'o acumulador {1} transbordou para os seus bits de guarda',
  'accumulator {} overflowed its 40 bits': 'o acumulador {1} transbordou os seus 40 bits',
  'SFTAC by {}, not -16 to 16': 'SFTAC de {1}, não de -16 a 16', 'a DO loop in {} others': 'um ciclo DO dentro de outros {1}',
  // its peripherals that are not emulated, by the bit that turns each on (mu810-rest.js)
  'the motor control PWM': 'o PWM de controlo de motores', 'quadrature encoder {}': 'o descodificador de quadratura {1}',
  'the data converter interface': 'a interface de conversores de dados (DCI)', 'the USB': 'o USB', 'CAN {}': 'o CAN {1}',
  'the CRC generator': 'o gerador de CRC', 'the real-time clock': 'o relógio de tempo real',
  'the reference clock output': 'a saída do relógio de referência', 'the auxiliary PLL': 'a PLL auxiliar', "the program's writes to the flash": 'as escritas do programa na flash',
  'comparator {}': 'o comparador {1}', 'DMA channel {}': 'o canal {1} do DMA',
  'oscillator failure': 'falha do oscilador', 'address error': 'erro de endereço', 'general hardware error': 'erro geral de hardware', 'stack error': 'erro da pilha', 'math error': 'erro aritmético', 'general software error': 'erro geral de software',
  "{} is not in the PIC16F87XA's instruction set": '{1} não está no conjunto de instruções do PIC16F87XA', 'no instruction has this opcode': 'nenhuma instrução tem este código',
  // a PIC32's exceptions (#5506)
  "{} is no instruction of the PIC32MX's": '{1} não é uma instrução do PIC32MX',
  "{}'s result does not fit in 32 bits": 'o resultado de {1} não cabe em 32 bits',
  'the PIC32MX has no coprocessor {} (floating point): {}': 'o PIC32MX não tem coprocessador {1} (vírgula flutuante): {2}', 'the PIC32MX has no coprocessor {}: {}': 'o PIC32MX não tem coprocessador {1}: {2}',
  'coprocessor 0 used in user mode': 'coprocessador 0 usado no modo de utilizador', 'address 0x{} used in user mode': 'endereço 0x{1} usado no modo de utilizador',
  'DERET outside debug mode': 'DERET fora do modo de depuração', 'misaligned instruction address 0x{}': 'endereço de instrução desalinhado 0x{1}',
  'misaligned load of {} bytes at 0x{}': 'leitura desalinhada de {1} bytes em 0x{2}', 'misaligned store of {} bytes at 0x{}': 'escrita desalinhada de {1} bytes em 0x{2}',
  'read of the physical address 0x{}: {}': 'leitura do endereço físico 0x{1}: {2}', 'write to the physical address 0x{}: {}': 'escrita no endereço físico 0x{1}: {2}',
  'primary oscillator': 'oscilador primário', 'primary oscillator with the PLL': 'oscilador primário com a PLL', 'secondary oscillator': 'oscilador secundário',
  'the program flash': 'a flash de programa', 'the boot flash': 'a flash de arranque',
  // a PIC16's MSSP: its modes not emulated, why the bus collided
  'an I2C slave': 'um periférico I2C', 'a firmware controlled I2C master': 'um mestre I2C controlado pelo programa', 'a reserved mode': 'um modo reservado',
  '{} at 0 at a start': '{1} a 0 num start', '{} at 0 in a start': '{1} a 0 durante um start', '{} at 0 in a repeated start': '{1} a 0 num start repetido',
  '{} at 0 in a stop': '{1} a 0 num stop', '{} at 0 after a stop': '{1} a 0 depois de um stop',
  '{} at 0 while the MSSP sends a 1': '{1} a 0 enquanto o MSSP envia um 1', '{} at 0 while the MSSP does not acknowledge': '{1} a 0 quando o MSSP não dá o acknowledge',
  // a PIC16's CCP modules' modes not emulated
  'a reserved': 'reservado', 'the capture': 'de captura', 'the compare': 'de comparação',
  // an MSP430's resets and its flash's access violations
  'an illegal instruction 0x{} at 0x{}': 'uma instrução ilegal 0x{1} em 0x{2}',
  'the PC out of range, 0x{}': 'o PC fora da gama, 0x{1}',
  'a flash controller register ({}) written with a wrong password ({})': 'um registo do controlador da flash ({1}) escrito com uma palavra-passe errada ({2})',
  'FRCTL0 written with a wrong password ({})': 'FRCTL0 escrito com uma palavra-passe errada ({1})',
  'WDTCTL written with a wrong password ({})': 'WDTCTL escrito com uma palavra-passe errada ({1})',
  'the watchdog timer expired (WDTCTL: neither held, WDTHOLD, nor cleared, WDTCNTCL, in time)': 'o temporizador watchdog expirou (WDTCTL: nem parado, WDTHOLD, nem posto a zero, WDTCNTCL, a tempo)',
  "a block write's next byte or word at {} written while WAIT is clear (FCTL3): lost, LOCK set": 'o byte ou a palavra seguinte de uma escrita em bloco em {1} escrito com WAIT a 0 (FCTL3): perdido, LOCK a 1',
  'a write to the flash at {} while it is being erased (BUSY): lost': 'uma escrita na flash em {1} enquanto está a ser apagada (BUSY): perdida',
  'a write to the flash at {} while it is being written (BUSY): lost': 'uma escrita na flash em {1} enquanto está a ser escrita (BUSY): perdida',
  "a write to the flash at {} while it is locked (FCTL3's LOCK): lost": 'uma escrita na flash em {1} enquanto está bloqueada (LOCK de FCTL3): perdida',
  "a write to the flash at {} with FCTL1's WRT clear: lost": 'uma escrita na flash em {1} com o WRT de FCTL1 a 0: perdida',
  "a block write started by a program in the flash (only the RAM's may: SLAU144 §7.3.3): lost, LOCK set": 'uma escrita em bloco iniciada por um programa na flash (só um na RAM o pode fazer: SLAU144 §7.3.3): perdida, LOCK a 1',
  'FCTL1 written while the flash is {}: ignored': 'FCTL1 escrito enquanto a flash está {1}: ignorado',
  'being block written and WAIT is clear': 'a ser escrita em bloco e WAIT está a 0', 'being erased': 'a ser apagada', 'being written': 'a ser escrita',
  'FCTL2 written while the flash is busy (BUSY): ignored': 'FCTL2 escrito com a flash ocupada (BUSY): ignorado',
};
const ASKS = { authentication: 'autenticação', 'a session kept': 'uma sessão guardada', 'a last will': 'uma última vontade (last will)' };
// a text of the tables as a pattern, each {} a value (one that begins a warning, a name: no space in it), and its
// Portuguese with the values put in
const bodyOf = (en, first) => en.split('{}').map(escRegExp).reduce((a, b, i) => `${a}${i === 1 && !a ? first : '(.*?)'}${b}`);
const filled = (pt, values) => pt.replace(/\{(\d)\}/g, (m, n) => partOf(values[n - 1]));
const PART_PATTERNS = Object.entries(WARNING_PARTS).filter(([en]) => en.includes('{}')).map(([en, pt]) => [new RegExp(`^${bodyOf(en, '(.+?)')}$`), pt]);
function partOf(text) {
  if (Object.hasOwn(WARNING_PARTS, text)) return WARNING_PARTS[text];
  for (const [re, pt] of PART_PATTERNS) { const m = re.exec(text); if (m) return filled(pt, m.slice(1)); }
  return text;
}
// (a PIC24's say where, its PC)
const warningPattern = (en, pt, first = '(\\S+)') => [new RegExp(`^([A-Za-z]\\w*): ${bodyOf(en, first)}( \\(PC 0x[0-9a-f]+\\))?$`),
  (m, id, ...rest) => { const n = en.split('{}').length - 1; return `${id}: ${filled(pt, rest.slice(0, n))}${rest[n] ?? ''}`; }];
// a Cortex-M's exceptions, as they begin a fault's line
const EXCEPTION = '((?:Reset|NMI|HardFault|MemManage|BusFault|UsageFault|SecureFault|SVCall|DebugMonitor|PendSV|SysTick|IRQ\\d+|exception \\d+))';

export const FIDELITY_PT = {
  ...NOTES,
  // Part Info's section
  Simulation: 'Simulação', Modelled: 'Modelado', Approximate: 'Aproximado', 'Not simulated': 'Não simulado',
  'Compiled engine': 'Motor compilado', 'Event-driven engine': 'Motor por eventos', 'Its processing system (PS)': 'O seu sistema de processamento (PS)', 'Its processing system (PS), its program compiled': 'O seu sistema de processamento (PS), o seu programa compilado', 'The board': 'A placa',
  'Its real firmware, in QEMU': 'O seu firmware real, no QEMU',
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
  // (a clock source that is not the design's, or whose every edge is an event, #11163: core/bench-own-clock.js)
  [/^([A-Za-z]\w*): its clock source (.+) is at (\S+ [kM]?Hz), its design is written for (\S+ [kM]?Hz) \(CLK_HZ\): it runs (\S+) times too (slowly|fast); set the source's Frequency to (\S+ [kM]?Hz)$/,
    (m, id, s, hz, w, k, way) => `${id}: a sua fonte de relógio ${s} está a ${hz}, o seu desenho foi escrito para ${w} (CLK_HZ): corre ${k} vezes ${way === 'fast' ? 'mais depressa' : 'mais devagar'} do que devia; ponha a Frequência da fonte a ${w}`],
  [/^(.+): a clock source of (\S+ [kM]?Hz) wired to (.+): each of its edges is an event of the circuit, and the bench runs far slower than real time$/, '$1: uma fonte de relógio de $2 ligada a $3: cada um dos seus flancos é um acontecimento do circuito, e a bancada corre muito mais devagar do que o tempo real'],
  [/^([A-Za-z]\w*): its clock (\S+) is not simulated, it stays 0: a run drives one clock of the board(?:, (\S+))?$/, (m, id, p, main) => `${id}: o seu relógio ${p} não é simulado, fica a 0: uma execução gera um só relógio da placa${main ? `, ${main}` : ''}`],
  // (the engines' own warnings, #9830)
  ...Object.entries(WARNINGS).map(([en, pt]) => warningPattern(en, pt)),
  // (an ESP32-C3's: a peripheral's name may have spaces)
  warningPattern('{} is not modelled: its registers read 0 and ignore writes', 'não modelado: {1}; os seus registos leem 0 e ignoram as escritas', '(.+?)'),
  // (a dsPIC33's, by its register's bit)
  warningPattern("{}'s {}, {}: not emulated on the dsPIC33EP512MU810, its registers are memory", '{2} de {1}, {3}: não emulado no dsPIC33EP512MU810, os seus registos são memória', '(\\w+)'),
  warningPattern('{} at {}: {}', '{1} em {2}: {3}', EXCEPTION),
  warningPattern('{}: {}', '{1}: {2}', EXCEPTION),
];
