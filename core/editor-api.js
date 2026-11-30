// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The APIs the text editor completes and explains (#6507): the Arduino's (its functions and constants, Serial, Wire, SPI),
// MicroPython's (machine and its Pin, PWM, ADC, I2C, SPI, UART, Timer; time; rp2; network) and CircuitPython's (board,
// digitalio, analogio, pwmio, busio, time): each name with its signature and a line of help, in English and Portuguese.
// A Python program's by what it imports (machine: MicroPython; board, digitalio…: CircuitPython; both when neither).
// The editor's completion, hover and signature help (web/js/editor-words.js). Isomorphic module, no imports.

// an entry: [name, kind, signature, English help, Portuguese help]
const e = (name, kind, sig, en, pt) => ({ label: name, type: kind, sig, help: { en, pt } });
const f = (name, sig, en, pt) => e(name, 'function', sig, en, pt);
const c = (name, en, pt) => e(name, 'constant', name, en, pt);
const k = (name, sig, en, pt) => e(name, 'class', sig, en, pt);

const ARDUINO = {
  globals: [
    f('pinMode', 'pinMode(pin, mode)', 'Makes a pin an input (INPUT, INPUT_PULLUP) or an output (OUTPUT).', 'Faz de um pino uma entrada (INPUT, INPUT_PULLUP) ou uma saída (OUTPUT).'),
    f('digitalWrite', 'digitalWrite(pin, value)', 'Sets an output pin HIGH or LOW.', 'Põe um pino de saída a HIGH ou LOW.'),
    f('digitalRead', 'digitalRead(pin)', 'Reads an input pin: HIGH or LOW.', 'Lê um pino de entrada: HIGH ou LOW.'),
    f('analogRead', 'analogRead(pin)', 'Reads an analog pin (A0..A5): 0 to 1023.', 'Lê um pino analógico (A0..A5): 0 a 1023.'),
    f('analogWrite', 'analogWrite(pin, value)', 'PWM on a pin: 0 (always off) to 255 (always on).', 'PWM num pino: 0 (sempre desligado) a 255 (sempre ligado).'),
    f('delay', 'delay(ms)', 'Waits a number of milliseconds (nothing else runs meanwhile).', 'Espera um número de milissegundos (nada mais corre entretanto).'),
    f('delayMicroseconds', 'delayMicroseconds(us)', 'Waits a number of microseconds.', 'Espera um número de microssegundos.'),
    f('millis', 'millis()', 'The milliseconds since the program started: to wait without blocking.', 'Os milissegundos desde que o programa começou: para esperar sem bloquear.'),
    f('micros', 'micros()', 'The microseconds since the program started.', 'Os microssegundos desde que o programa começou.'),
    f('attachInterrupt', 'attachInterrupt(interrupt, isr, mode)', 'Calls isr on a pin\'s change (CHANGE, RISING, FALLING, LOW).', 'Chama isr quando um pino muda (CHANGE, RISING, FALLING, LOW).'),
    f('detachInterrupt', 'detachInterrupt(interrupt)', 'Stops calling a pin\'s interrupt function.', 'Deixa de chamar a função de interrupção de um pino.'),
    f('digitalPinToInterrupt', 'digitalPinToInterrupt(pin)', 'The interrupt of a pin (2 or 3 on the Uno), for attachInterrupt.', 'A interrupção de um pino (2 ou 3 no Uno), para attachInterrupt.'),
    f('tone', 'tone(pin, frequency, duration)', 'A square wave of a frequency on a pin (a buzzer).', 'Uma onda quadrada com uma frequência num pino (um buzzer).'),
    f('noTone', 'noTone(pin)', 'Stops a pin\'s tone.', 'Para o tom de um pino.'),
    f('map', 'map(value, fromLow, fromHigh, toLow, toHigh)', 'A value of one range in another (whole numbers).', 'Um valor de um intervalo noutro (números inteiros).'),
    f('constrain', 'constrain(x, a, b)', 'x kept between a and b.', 'x mantido entre a e b.'),
    f('random', 'random(min, max)', 'A pseudo-random number from min to max - 1.', 'Um número pseudo-aleatório de min a max - 1.'),
    f('randomSeed', 'randomSeed(seed)', 'Starts the pseudo-random numbers from a seed.', 'Começa os números pseudo-aleatórios a partir de uma semente.'),
    f('bitRead', 'bitRead(x, n)', 'Bit n of x.', 'O bit n de x.'),
    f('bitWrite', 'bitWrite(x, n, b)', 'Sets bit n of x to b.', 'Põe o bit n de x a b.'),
    f('bitSet', 'bitSet(x, n)', 'Sets bit n of x to 1.', 'Põe o bit n de x a 1.'),
    f('bitClear', 'bitClear(x, n)', 'Sets bit n of x to 0.', 'Põe o bit n de x a 0.'),
    f('shiftOut', 'shiftOut(dataPin, clockPin, bitOrder, value)', 'Sends a byte a bit at a time (MSBFIRST or LSBFIRST).', 'Envia um byte um bit de cada vez (MSBFIRST ou LSBFIRST).'),
    f('shiftIn', 'shiftIn(dataPin, clockPin, bitOrder)', 'Reads a byte a bit at a time.', 'Lê um byte um bit de cada vez.'),
    f('pulseIn', 'pulseIn(pin, value, timeout)', 'How long a pulse on a pin lasts, in microseconds.', 'Quanto dura um impulso num pino, em microssegundos.'),
    f('setup', 'void setup()', 'Runs once, at the start: the pins\' modes, Serial.begin.', 'Corre uma vez, no início: os modos dos pinos, Serial.begin.'),
    f('loop', 'void loop()', 'Runs again and again, after setup.', 'Corre vezes sem conta, depois de setup.'),
    c('HIGH', 'A pin\'s high level (1, 5 V on the Uno).', 'O nível alto de um pino (1, 5 V no Uno).'),
    c('LOW', 'A pin\'s low level (0, 0 V).', 'O nível baixo de um pino (0, 0 V).'),
    c('INPUT', 'pinMode\'s input, with no pull-up.', 'A entrada de pinMode, sem pull-up.'),
    c('INPUT_PULLUP', 'pinMode\'s input with its pull-up: HIGH when nothing drives it.', 'A entrada de pinMode com pull-up: HIGH quando nada a liga.'),
    c('OUTPUT', 'pinMode\'s output.', 'A saída de pinMode.'),
    c('LED_BUILTIN', 'The board\'s LED\'s pin (13 on the Uno).', 'O pino do LED da placa (13 no Uno).'),
    c('CHANGE', 'attachInterrupt\'s mode: on any change.', 'O modo de attachInterrupt: em qualquer mudança.'),
    c('RISING', 'attachInterrupt\'s mode: from LOW to HIGH.', 'O modo de attachInterrupt: de LOW para HIGH.'),
    c('FALLING', 'attachInterrupt\'s mode: from HIGH to LOW.', 'O modo de attachInterrupt: de HIGH para LOW.'),
    c('MSBFIRST', 'shiftOut\'s order: the most significant bit first.', 'A ordem de shiftOut: o bit mais significativo primeiro.'),
    c('LSBFIRST', 'shiftOut\'s order: the least significant bit first.', 'A ordem de shiftOut: o bit menos significativo primeiro.'),
    ...['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].map((a) => c(a, `The analog pin ${a}.`, `O pino analógico ${a}.`)),
    k('Serial', 'Serial', 'The serial port (pins 0 and 1, the USB).', 'A porta série (pinos 0 e 1, o USB).'),
    k('Wire', 'Wire', 'The I²C bus (A4 SDA, A5 SCL on the Uno).', 'O barramento I²C (A4 SDA, A5 SCL no Uno).'),
    k('SPI', 'SPI', 'The SPI bus (13 SCK, 11 MOSI, 12 MISO on the Uno).', 'O barramento SPI (13 SCK, 11 MOSI, 12 MISO no Uno).'),
  ],
  members: {
    Serial: [
      f('begin', 'Serial.begin(baud)', 'Opens the serial port at a speed (9600, 115200).', 'Abre a porta série a uma velocidade (9600, 115200).'),
      f('print', 'Serial.print(value)', 'Writes a value (a number as its digits).', 'Escreve um valor (um número pelos seus algarismos).'),
      f('println', 'Serial.println(value)', 'Writes a value and a new line.', 'Escreve um valor e uma linha nova.'),
      f('write', 'Serial.write(byte)', 'Writes a byte as it is.', 'Escreve um byte tal como é.'),
      f('available', 'Serial.available()', 'The bytes received and not read yet.', 'Os bytes recebidos ainda por ler.'),
      f('read', 'Serial.read()', 'The next byte received, or -1 when none.', 'O byte recebido seguinte, ou -1 se não houver.'),
      f('end', 'Serial.end()', 'Closes the serial port.', 'Fecha a porta série.'),
    ],
    Wire: [
      f('begin', 'Wire.begin()', 'Starts the I²C bus as its master.', 'Começa o barramento I²C como mestre.'),
      f('beginTransmission', 'Wire.beginTransmission(address)', 'Starts writing to a device.', 'Começa a escrever num dispositivo.'),
      f('write', 'Wire.write(byte)', 'Queues a byte to write.', 'Junta um byte a escrever.'),
      f('endTransmission', 'Wire.endTransmission()', 'Writes the queued bytes: 0 when the device answered.', 'Escreve os bytes juntos: 0 quando o dispositivo respondeu.'),
      f('requestFrom', 'Wire.requestFrom(address, count)', 'Reads a number of bytes from a device.', 'Lê um número de bytes de um dispositivo.'),
      f('read', 'Wire.read()', 'The next byte read.', 'O byte lido seguinte.'),
      f('available', 'Wire.available()', 'The bytes read and not taken yet.', 'Os bytes lidos ainda por tirar.'),
    ],
    SPI: [
      f('begin', 'SPI.begin()', 'Starts the SPI bus.', 'Começa o barramento SPI.'),
      f('transfer', 'SPI.transfer(byte)', 'Sends a byte and returns the byte received.', 'Envia um byte e devolve o byte recebido.'),
      f('beginTransaction', 'SPI.beginTransaction(SPISettings(speed, order, mode))', 'Sets the bus\'s speed, order and mode for a device.', 'Acerta a velocidade, a ordem e o modo do barramento para um dispositivo.'),
      f('endTransaction', 'SPI.endTransaction()', 'Ends a device\'s transaction.', 'Acaba a transação de um dispositivo.'),
    ],
  },
};

const MICROPYTHON = {
  globals: [
    k('machine', 'machine', 'The board\'s hardware: Pin, PWM, ADC, I2C, SPI, UART, Timer.', 'O hardware da placa: Pin, PWM, ADC, I2C, SPI, UART, Timer.'),
    k('time', 'time', 'Waits and times: sleep, sleep_ms, ticks_ms.', 'Esperas e tempos: sleep, sleep_ms, ticks_ms.'),
    k('rp2', 'rp2', 'The RP2040\'s own: its PIO state machines.', 'O próprio do RP2040: as máquinas de estados PIO.'),
    k('network', 'network', 'Wi-Fi (an ESP32\'s, a Pico W\'s).', 'O Wi-Fi (de um ESP32, de um Pico W).'),
  ],
  members: {
    machine: [
      k('Pin', 'Pin(id, mode=-1, pull=-1, value)', 'A pin: Pin(25, Pin.OUT), Pin(14, Pin.IN, Pin.PULL_UP).', 'Um pino: Pin(25, Pin.OUT), Pin(14, Pin.IN, Pin.PULL_UP).'),
      k('PWM', 'PWM(pin, freq, duty_u16)', 'PWM on a pin: its frequency and its duty cycle.', 'PWM num pino: a frequência e o ciclo de trabalho.'),
      k('ADC', 'ADC(pin)', 'An analog input: read_u16() from 0 to 65535.', 'Uma entrada analógica: read_u16() de 0 a 65535.'),
      k('I2C', 'I2C(id, scl, sda, freq=400000)', 'An I²C bus.', 'Um barramento I²C.'),
      k('SPI', 'SPI(id, baudrate, sck, mosi, miso)', 'An SPI bus.', 'Um barramento SPI.'),
      k('UART', 'UART(id, baudrate=9600, tx, rx)', 'A serial port.', 'Uma porta série.'),
      k('Timer', 'Timer(id=-1, mode=Timer.PERIODIC, period, callback)', 'Calls a function periodically or once.', 'Chama uma função periodicamente ou uma vez.'),
      f('freq', 'machine.freq(hz)', 'The CPU\'s frequency (read, or set).', 'A frequência do CPU (lida, ou acertada).'),
      f('reset', 'machine.reset()', 'Resets the board.', 'Faz reset à placa.'),
    ],
    Pin: [
      c('IN', 'An input pin.', 'Um pino de entrada.'), c('OUT', 'An output pin.', 'Um pino de saída.'),
      c('PULL_UP', 'Its pull-up resistor: 1 when nothing drives it.', 'A resistência de pull-up: 1 quando nada o liga.'),
      c('PULL_DOWN', 'Its pull-down resistor: 0 when nothing drives it.', 'A resistência de pull-down: 0 quando nada o liga.'),
      c('IRQ_RISING', 'irq\'s trigger: from 0 to 1.', 'O disparo de irq: de 0 para 1.'), c('IRQ_FALLING', 'irq\'s trigger: from 1 to 0.', 'O disparo de irq: de 1 para 0.'),
      f('value', 'pin.value(x)', 'Reads the pin (no argument) or sets it (0 or 1).', 'Lê o pino (sem argumento) ou acerta-o (0 ou 1).'),
      f('on', 'pin.on()', 'Sets the pin to 1.', 'Põe o pino a 1.'), f('off', 'pin.off()', 'Sets the pin to 0.', 'Põe o pino a 0.'),
      f('toggle', 'pin.toggle()', 'Inverts the pin.', 'Inverte o pino.'),
      f('irq', 'pin.irq(handler, trigger)', 'Calls handler(pin) on the pin\'s change.', 'Chama handler(pin) quando o pino muda.'),
    ],
    PWM: [
      f('freq', 'pwm.freq(hz)', 'The PWM\'s frequency.', 'A frequência do PWM.'),
      f('duty_u16', 'pwm.duty_u16(value)', 'The duty cycle, from 0 to 65535 (read with no argument).', 'O ciclo de trabalho, de 0 a 65535 (lido sem argumento).'),
      f('deinit', 'pwm.deinit()', 'Stops the PWM.', 'Para o PWM.'),
    ],
    ADC: [f('read_u16', 'adc.read_u16()', 'The input\'s level, from 0 to 65535.', 'O nível da entrada, de 0 a 65535.')],
    I2C: [
      f('scan', 'i2c.scan()', 'The addresses of the devices that answer.', 'Os endereços dos dispositivos que respondem.'),
      f('writeto', 'i2c.writeto(addr, buf)', 'Writes bytes to a device.', 'Escreve bytes num dispositivo.'),
      f('readfrom', 'i2c.readfrom(addr, nbytes)', 'Reads bytes from a device.', 'Lê bytes de um dispositivo.'),
    ],
    SPI: [
      f('write', 'spi.write(buf)', 'Writes bytes.', 'Escreve bytes.'), f('read', 'spi.read(nbytes)', 'Reads bytes.', 'Lê bytes.'),
      f('write_readinto', 'spi.write_readinto(write_buf, read_buf)', 'Writes and reads at the same time.', 'Escreve e lê ao mesmo tempo.'),
    ],
    UART: [
      f('write', 'uart.write(buf)', 'Writes bytes.', 'Escreve bytes.'), f('read', 'uart.read(nbytes)', 'Reads bytes (None when none).', 'Lê bytes (None se não houver).'),
      f('readline', 'uart.readline()', 'Reads a line.', 'Lê uma linha.'), f('any', 'uart.any()', 'The bytes waiting to be read.', 'Os bytes à espera de ser lidos.'),
    ],
    Timer: [
      c('PERIODIC', 'Timer\'s mode: again and again.', 'O modo de Timer: vezes sem conta.'), c('ONE_SHOT', 'Timer\'s mode: once.', 'O modo de Timer: uma vez.'),
      f('init', 'timer.init(mode, period, callback)', 'Starts the timer: callback(timer) every period ms.', 'Começa o temporizador: callback(timer) a cada period ms.'),
      f('deinit', 'timer.deinit()', 'Stops the timer.', 'Para o temporizador.'),
    ],
    time: [
      f('sleep', 'time.sleep(seconds)', 'Waits a number of seconds.', 'Espera um número de segundos.'),
      f('sleep_ms', 'time.sleep_ms(ms)', 'Waits a number of milliseconds.', 'Espera um número de milissegundos.'),
      f('sleep_us', 'time.sleep_us(us)', 'Waits a number of microseconds.', 'Espera um número de microssegundos.'),
      f('ticks_ms', 'time.ticks_ms()', 'A millisecond counter: to wait without blocking.', 'Um contador de milissegundos: para esperar sem bloquear.'),
      f('ticks_us', 'time.ticks_us()', 'A microsecond counter.', 'Um contador de microssegundos.'),
      f('ticks_diff', 'time.ticks_diff(new, old)', 'The time between two ticks, counter wrap included.', 'O tempo entre dois ticks, com a volta do contador.'),
    ],
    rp2: [
      k('PIO', 'rp2.PIO(id)', 'A PIO block.', 'Um bloco PIO.'),
      k('StateMachine', 'rp2.StateMachine(id, program, freq, set_base)', 'A PIO state machine running a program.', 'Uma máquina de estados PIO a correr um programa.'),
      f('asm_pio', '@rp2.asm_pio(set_init)', 'Makes a function a PIO program.', 'Faz de uma função um programa PIO.'),
    ],
    network: [
      k('WLAN', 'network.WLAN(network.STA_IF)', 'A Wi-Fi interface.', 'Uma interface Wi-Fi.'),
      c('STA_IF', 'WLAN\'s station: it joins a network.', 'A estação de WLAN: liga-se a uma rede.'),
    ],
  },
};

const CIRCUITPYTHON = {
  globals: [
    k('board', 'board', 'The board\'s pins by their names: board.GP25, board.LED.', 'Os pinos da placa pelos nomes: board.GP25, board.LED.'),
    k('digitalio', 'digitalio', 'Digital pins: DigitalInOut, Direction, Pull.', 'Pinos digitais: DigitalInOut, Direction, Pull.'),
    k('analogio', 'analogio', 'Analog pins: AnalogIn.', 'Pinos analógicos: AnalogIn.'),
    k('pwmio', 'pwmio', 'Pulse-width modulation: PWMOut.', 'Modulação por largura de impulso: PWMOut.'),
    k('busio', 'busio', 'Buses: I2C, SPI, UART.', 'Barramentos: I2C, SPI, UART.'),
    k('time', 'time', 'Waits and times: sleep, monotonic.', 'Esperas e tempos: sleep, monotonic.'),
  ],
  members: {
    board: [c('LED', 'The board\'s LED.', 'O LED da placa.'), ...Array.from({ length: 29 }, (_, i) => c(`GP${i}`, `The pin GP${i}.`, `O pino GP${i}.`))],
    digitalio: [
      k('DigitalInOut', 'digitalio.DigitalInOut(pin)', 'A digital pin: its direction, its value.', 'Um pino digital: a direção, o valor.'),
      k('Direction', 'digitalio.Direction', 'A pin\'s direction: INPUT, OUTPUT.', 'A direção de um pino: INPUT, OUTPUT.'),
      k('Pull', 'digitalio.Pull', 'A pin\'s pull: UP, DOWN.', 'O pull de um pino: UP, DOWN.'),
    ],
    DigitalInOut: [
      c('direction', 'Its direction: Direction.INPUT or Direction.OUTPUT.', 'A direção: Direction.INPUT ou Direction.OUTPUT.'),
      c('value', 'Its value: True or False.', 'O valor: True ou False.'), c('pull', 'Its pull: Pull.UP, Pull.DOWN or None.', 'O pull: Pull.UP, Pull.DOWN ou None.'),
      f('switch_to_output', 'pin.switch_to_output(value=False)', 'Makes it an output.', 'Faz dele uma saída.'),
      f('switch_to_input', 'pin.switch_to_input(pull=None)', 'Makes it an input.', 'Faz dele uma entrada.'),
      f('deinit', 'pin.deinit()', 'Frees the pin.', 'Liberta o pino.'),
    ],
    Direction: [c('INPUT', 'An input.', 'Uma entrada.'), c('OUTPUT', 'An output.', 'Uma saída.')],
    Pull: [c('UP', 'A pull-up.', 'Um pull-up.'), c('DOWN', 'A pull-down.', 'Um pull-down.')],
    analogio: [k('AnalogIn', 'analogio.AnalogIn(pin)', 'An analog input: its value from 0 to 65535.', 'Uma entrada analógica: o valor de 0 a 65535.')],
    AnalogIn: [c('value', 'Its level, from 0 to 65535.', 'O nível, de 0 a 65535.'), c('reference_voltage', 'Its full scale\'s voltage.', 'A tensão do fim de escala.')],
    pwmio: [k('PWMOut', 'pwmio.PWMOut(pin, frequency=500, duty_cycle=0)', 'PWM on a pin.', 'PWM num pino.')],
    PWMOut: [c('duty_cycle', 'Its duty cycle, from 0 to 65535.', 'O ciclo de trabalho, de 0 a 65535.'), c('frequency', 'Its frequency, in Hz.', 'A frequência, em Hz.')],
    busio: [
      k('I2C', 'busio.I2C(scl, sda, frequency=100000)', 'An I²C bus.', 'Um barramento I²C.'),
      k('SPI', 'busio.SPI(clock, MOSI, MISO)', 'An SPI bus.', 'Um barramento SPI.'),
      k('UART', 'busio.UART(tx, rx, baudrate=9600)', 'A serial port.', 'Uma porta série.'),
    ],
    time: [
      f('sleep', 'time.sleep(seconds)', 'Waits a number of seconds.', 'Espera um número de segundos.'),
      f('monotonic', 'time.monotonic()', 'The seconds since the board started: to wait without blocking.', 'Os segundos desde que a placa arrancou: para esperar sem bloquear.'),
      f('monotonic_ns', 'time.monotonic_ns()', 'The same, in nanoseconds.', 'O mesmo, em nanossegundos.'),
    ],
  },
};

const merge = (a, b) => ({ globals: [...a.globals, ...b.globals], members: { ...b.members, ...a.members, time: [...a.members.time, ...b.members.time.filter((x) => !a.members.time.some((y) => y.label === x.label))] } });
const MICRO = /^\s*(from\s+machine\b|import\s+machine\b|from\s+rp2\b|import\s+rp2\b)/m;
const CIRCUIT = /^\s*(import|from)\s+(board|digitalio|analogio|pwmio|busio)\b/m;

/** The API of the language `syntax` for a file's text `text`: { globals, members (by a module's or a class's name) }, or
 *  null (none): an Arduino sketch's or an AVR's C++'s the Arduino's; a Python program's MicroPython's or CircuitPython's
 *  by what it imports (both when neither). */
export function apiOf(syntax, text = '', cpu = null) {
  if (syntax === 'arduino' || (syntax === 'cpp' && cpu === 'avr')) return ARDUINO;
  if (syntax !== 'python') return null;
  const micro = MICRO.test(text), circuit = CIRCUIT.test(text);
  return micro && !circuit ? MICROPYTHON : circuit && !micro ? CIRCUITPYTHON : merge(MICROPYTHON, CIRCUITPYTHON);
}

// a Python program's names made of a class of the API: `led = Pin(25, Pin.OUT)` (led: Pin), `p = digitalio.DigitalInOut(…)`
const MADE = /^\s*(?:self\.)?(\w+)\s*=\s*(?:\w+\.)?(\w+)\s*\(/gm;

/** The members of `name` in `api` for the text `text`: a module's or a class's, or those of the class `name` was made
 *  of (`led` of `led = Pin(…)`); [] when none. */
export function membersOf(api, name, text = '') {
  if (!api) return [];
  if (api.members[name]) return api.members[name];
  for (const m of String(text).matchAll(MADE)) if (m[1] === name && api.members[m[2]]) return api.members[m[2]];
  return [];
}

/** The entry of `name` (after `owner.`, when given) in `api`, or null. */
export function apiEntry(api, name, owner = null, text = '') {
  if (!api) return null;
  return (owner ? membersOf(api, owner, text) : api.globals).find((x) => x.label === name) ?? null;
}
