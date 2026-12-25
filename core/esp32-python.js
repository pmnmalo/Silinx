// Silinx - an ESP32 node's MicroPython modules (#5495, docs/SPECIFICATION.md, The ESP32): `machine` (Pin, UART, Timer, PWM,
// ADC, SPI, SoftSPI, I2C, SoftI2C) and `time` of Silinx's own, behavioural, over the bridge `_silinx`
// (core/esp32-engine.js: the node's virtual time, its pins, its UARTs, its buses: core/esp32-buses.js), put into
// sys.modules before the program runs; and the trace that gives each line of the program its time. The same program
// runs on a real ESP32 with MicroPython's own modules. Only the program's own lines are timed (its frames', `<string>`:
// exec's), not these modules'. A Timer's callback runs between two lines of the program once its time has come (and
// during a sleep at its time), its own lines not timed (the trace's callback runs it); a bus step (an SPI transfer, an
// I²C byte) waits for its end, its result read by the node from the other end's levels.
//
// A documented call the node does not simulate raises a NotImplementedError with its name (_no, #9745).
//
// Isomorphic ES module, no DOM; its imports the node's files' writing (core/micropython-files.js), its chip's description
// (core/esp32-chips.js), the network's, the micro:bit's and asyncio's Python, none with a DOM.
import { nodeFilesSetup, textOf } from './micropython-files.js';
import { NETWORK_SETUP } from './micropython-net.js';
import { esp32Chip, chipPython } from './esp32-chips.js';
import { microbitModules } from './microbit-python.js';
import { ESP8266 } from './esp8266-python.js';
import { ASYNCIO_SETUP } from './micropython-asyncio.js';

/** The time a line of Python takes on the node (ps): 1 µs, a behavioural ESP32's (said in its fidelity notes). */
export const LINE_PS = 1e6;

const MODULES = `import sys, _silinx
class _SilinxModule:
    pass
def _module(name, **names):
    m = _SilinxModule()
    for k in names:
        setattr(m, k, names[k])
    sys.modules[name] = m
    return m
def _bytes(a):
    # (the node's bytes as a hex string: the program holds no JavaScript object, #6323)
    return bytes.fromhex(a)
_WHO = "ESP32"
def _no(what, why="not simulated"):
    # (a call the board has and this node does not: said by its name, not as an attribute the program got wrong)
    def f(*a, **kw):
        raise NotImplementedError("%s: %s in Silinx's behavioural %s" % (what, why, _WHO))
    return f
class _NoMem:
    # (machine.mem8, mem16, mem32: the chip's registers by their addresses)
    def __init__(self, name):
        self._no = _no("machine." + name)
    def __getitem__(self, a):
        self._no()
    def __setitem__(self, a, v):
        self._no()
class Pin:
    IN = 1
    OUT = 3
    OPEN_DRAIN = 7
    PULL_UP = 2
    PULL_DOWN = 1
    IRQ_RISING = 1
    IRQ_FALLING = 2
    # (one object a pin, whatever it is asked by, as the ports' tables have it: Pin(5) is Pin(5), #10473; _made, a port's
    # class's own: a class the program makes of Pin has none, and an object at each call; _set, what each was set to)
    _made = {}
    _set = {}
    def __new__(cls, *a, **kw):
        made = cls.__dict__.get("_made")
        if made is None or not (a or "id" in kw):
            return object.__new__(cls)
        n = cls._find(a[0] if a else kw["id"])
        if n not in made:
            made[n] = object.__new__(cls)
        return made[n]
    @staticmethod
    def _find(id):
        id = _pid(id)
        if id not in _CHIP["gpio"]:
            raise ValueError("invalid pin")
        return id
    def __init__(self, id, mode=-1, pull=-1, value=None):
        self.id = self._find(id)
        self.init(mode, pull, value)
    def __repr__(self):
        # (machine_pin_print's: its open drain an output too)
        mode, pull = Pin._set.get(self.id, (1, -1))
        return "Pin(%d, mode=Pin.%s%s)" % (self.id, "OUT" if mode & 2 else "IN", {1: ", pull=Pin.PULL_DOWN", 2: ", pull=Pin.PULL_UP", 3: ", pull=Pin.PULL_UP"}.get(pull, ""))
    def _mode(self, mode, pull):
        # (the node's: 1 an input, 3 an output, 7 an open drain; 1 a pull-down, 2 a pull-up; -1 a mode left as it is)
        _silinx.pin_mode(self.id, mode, pull)
        Pin._set[self.id] = (Pin._set.get(self.id, (1, -1))[0] if mode == -1 else mode, pull)
    def init(self, mode=-1, pull=-1, value=None):
        if mode != -1 and mode & 2 and self.id in _CHIP["input"]:
            raise ValueError("pin can only be input")
        if mode != -1 or pull != -1:
            self._mode(mode, pull)
        if value is not None:
            self.value(value)
    def value(self, v=None):
        if v is None:
            return _silinx.pin_get(self.id)
        _silinx.pin_set(self.id, 1 if v else 0)
    def __call__(self, v=None):
        return self.value(v)
    def on(self):
        self.value(1)
    def off(self):
        self.value(0)
    def toggle(self):
        self.value(1 - self.value())
    irq = _no("Pin.irq", "no interrupts")
class UART:
    def __init__(self, id, baudrate=115200, bits=8, parity=None, stop=1, tx=None, rx=None, **kw):
        if id not in _CHIP["uart"]:
            raise ValueError("UART(%d) does not exist" % id)
        self.id = id
        self.init(baudrate, bits, parity, stop, tx=tx, rx=rx)
    def init(self, baudrate=115200, bits=8, parity=None, stop=1, tx=None, rx=None, **kw):
        _silinx.uart_init(self.id, baudrate, bits, -1 if parity is None else parity, stop, -1 if tx is None else _pid(tx), -1 if rx is None else _pid(rx))
    def write(self, buf):
        b = buf.encode() if isinstance(buf, str) else bytes(buf)
        _silinx.uart_write(self.id, list(b))
        return len(b)
    def any(self):
        return _silinx.uart_any(self.id)
    def read(self, n=-1):
        got = _bytes(_silinx.uart_read(self.id, n))
        return got if len(got) else None
    def readline(self):
        got = _bytes(_silinx.uart_readline(self.id))
        return got if len(got) else None
    def readinto(self, buf, nbytes=-1):
        got = self.read(len(buf) if nbytes < 0 else min(nbytes, len(buf)))
        if got is None:
            return None
        for i in range(len(got)):
            buf[i] = got[i]
        return len(got)
    deinit = _no("UART.deinit")
    flush = _no("UART.flush")
    txdone = _no("UART.txdone")
    sendbreak = _no("UART.sendbreak")
    irq = _no("UART.irq", "no interrupts")
def _pid(p):
    # (a pin's GPIO: a Pin's, or a name's of the board's, its MicroPython's own: 'D0', #10123)
    if isinstance(p, Pin):
        return p.id
    if isinstance(p, str):
        if p not in _CHIP.get("names", {}):
            raise ValueError("invalid pin")
        return _CHIP["names"][p]
    return p
if "names" in _CHIP:
    Pin.board = _SilinxModule()
    for _k in _CHIP["names"]:
        setattr(Pin.board, _k, Pin(_CHIP["names"][_k]))
_timers = []
_busy = [False]
def _next():
    n = None
    for x in _timers:
        if n is None or x[0] < n:
            n = x[0]
    return n
def _due():
    # (the Timers whose time has come, their callbacks one at a time, in their times' order)
    if _busy[0] or not _timers:
        return
    _busy[0] = True
    try:
        while _timers:
            t = _timers[0]
            for x in _timers:
                if x[0] < t[0]:
                    t = x
            if t[0] > _silinx.now_us():
                break
            if t[1]:
                t[0] += t[1]
            else:
                _timers.remove(t)
            t[2](t[3])
    finally:
        _busy[0] = False
def _sleep_us(us):
    end = _silinx.now_us() + us
    while True:
        n = None if _busy[0] else _next()
        if n is None or n >= end:
            break
        if _silinx.sleep_us(n - _silinx.now_us()):
            _wait()
        _due()
    if _silinx.sleep_us(end - _silinx.now_us()):
        _wait()
class Timer:
    ONE_SHOT = 0
    PERIODIC = 1
    def __init__(self, id=-1, **kw):
        self.id = id
        self._t = None
        if kw:
            self.init(**kw)
    def init(self, mode=1, period=-1, freq=-1, callback=None, tick_hz=1000):
        self.deinit()
        us = 1000000 / freq if freq > 0 else period * 1000000 / tick_hz if period >= 0 else 1000000
        self._t = [_silinx.now_us() + us, us if mode == Timer.PERIODIC else 0, callback, self]
        if callback:
            _timers.append(self._t)
    def deinit(self):
        for i in range(len(_timers)):
            if _timers[i] is self._t:
                del _timers[i]
                break
        self._t = None
    value = _no("Timer.value")
class PWM:
    def __init__(self, dest, freq=5000, duty=None, duty_u16=None, duty_ns=None, **kw):
        self._pin = _pid(dest)
        self._f = 0
        self._d = 32768
        self.init(freq, duty, duty_u16, duty_ns)
    def init(self, freq=None, duty=None, duty_u16=None, duty_ns=None, **kw):
        if freq is not None:
            if not 1 <= freq <= 40000000:
                raise ValueError("frequency must be from 1Hz to 40MHz")
            self._f = int(freq)
        if duty is not None:
            self._d = int(duty) * 65535 // 1023
        if duty_u16 is not None:
            self._d = int(duty_u16)
        if duty_ns is not None:
            self._d = int(duty_ns) * self._f * 65535 // 1000000000
        self._d = max(0, min(65535, self._d))
        _silinx.pwm(self._pin, self._f, self._d)
    def deinit(self):
        self._f = 0
        _silinx.pwm(self._pin, 0, 0)
    def freq(self, f=None):
        if f is None:
            return self._f
        self.init(freq=f)
    def duty(self, d=None):
        if d is None:
            return self._d * 1023 // 65535
        self.init(duty=d)
    def duty_u16(self, d=None):
        if d is None:
            return self._d
        self.init(duty_u16=d)
    def duty_ns(self, d=None):
        if d is None:
            return self._d * 1000000000 // (65535 * self._f) if self._f else 0
        self.init(duty_ns=d)
def _adc_share(pin, full):
    # (its pin's voltage as a share of its full scale, #9268: a circuit's, else its level's, 0 or all)
    v = _silinx.adcv(pin)
    if v < -1e8:
        return 1.0 if _silinx.adc(pin) else 0.0
    return min(max(v / full, 0.0), 1.0)
_ADC_FULL = (0.95, 1.25, 1.75, 2.45)
class ADC:
    ATTN_0DB = 0
    ATTN_2_5DB = 1
    ATTN_6DB = 2
    ATTN_11DB = 3
    WIDTH_9BIT = 9
    WIDTH_10BIT = 10
    WIDTH_11BIT = 11
    WIDTH_12BIT = 12
    def __init__(self, pin, atten=None, **kw):
        self._pin = _pid(pin)
        if self._pin not in _CHIP["adc"]:
            raise ValueError("invalid Pin for ADC")
        self._bits = 12
        self._atten = 0 if atten is None else atten
    def atten(self, a):
        self._atten = a
    def width(self, w):
        self._bits = w
    def read_u16(self):
        return round(_adc_share(self._pin, _ADC_FULL[self._atten]) * 65535)
    def read(self):
        return round(_adc_share(self._pin, _ADC_FULL[self._atten]) * ((1 << self._bits) - 1))
    def read_uv(self):
        return round(_adc_share(self._pin, _ADC_FULL[self._atten]) * _ADC_FULL[self._atten] * 1000000)
def _bus(key):
    # (a bus step's end waited for, then its result, the node's)
    if _silinx.bus_wait():
        _wait()
    while not _silinx.bus_ready(key):
        _silinx.hold()
        _wait()
    return _silinx.bus_take(key)
_soft = [100]
class SPI:
    MSB = 0
    LSB = 1
    _PINS = _CHIP["spi"]
    def __init__(self, id, baudrate=500000, polarity=0, phase=0, bits=8, firstbit=0, sck=None, mosi=None, miso=None, **kw):
        if id not in SPI._PINS and id != -1:
            raise ValueError("SPI(%d) doesn't exist" % id)
        self.id = id
        if id == -1:
            self._key = _soft[0]
            _soft[0] += 1
        else:
            self._key = id
        self.init(baudrate, polarity, phase, bits, firstbit, sck, mosi, miso)
    def init(self, baudrate=500000, polarity=0, phase=0, bits=8, firstbit=0, sck=None, mosi=None, miso=None, **kw):
        d = SPI._PINS.get(self.id, (None, None, None))
        pins = [d[i] if x is None else _pid(x) for i, x in enumerate((sck, mosi, miso))]
        if None in pins:
            raise ValueError("SoftSPI needs its sck, mosi and miso")
        if not 1 <= bits <= 8:
            raise ValueError("bits must be from 1 to 8")
        _silinx.spi_init(self._key, pins[0], pins[1], pins[2], baudrate, polarity, phase, bits, firstbit)
    def deinit(self):
        pass
    def _xfer(self, data):
        _silinx.spi_xfer(self._key, list(data))
        return _bytes(_bus("spi%d" % self._key))
    def write(self, buf):
        self._xfer(bytes(buf))
    def read(self, n, write=0):
        return self._xfer(bytes([write]) * n)
    def readinto(self, buf, write=0):
        got = self._xfer(bytes([write]) * len(buf))
        for i in range(len(buf)):
            buf[i] = got[i]
    def write_readinto(self, wbuf, rbuf):
        got = self._xfer(bytes(wbuf))
        for i in range(len(rbuf)):
            rbuf[i] = got[i]
class SoftSPI(SPI):
    def __init__(self, baudrate=500000, polarity=0, phase=0, bits=8, firstbit=0, sck=None, mosi=None, miso=None, **kw):
        SPI.__init__(self, -1, baudrate, polarity, phase, bits, firstbit, sck, mosi, miso)
def _mem(memaddr, addrsize):
    return bytes([(memaddr >> s) & 0xff for s in range(addrsize - 8, -1, -8)])
class I2C:
    _PINS = _CHIP["i2c"]
    def __init__(self, id=-1, scl=None, sda=None, freq=400000, **kw):
        if id not in I2C._PINS and id != -1:
            raise ValueError("I2C(%d) doesn't exist" % id)
        self.id = id
        if id == -1:
            self._key = _soft[0]
            _soft[0] += 1
        else:
            self._key = id
        self.init(scl, sda, freq)
    def init(self, scl=None, sda=None, freq=400000, **kw):
        d = I2C._PINS.get(self.id, (None, None))
        pins = [d[i] if x is None else _pid(x) for i, x in enumerate((scl, sda))]
        if None in pins:
            raise ValueError("SoftI2C needs its scl and sda")
        _silinx.i2c_init(self._key, pins[0], pins[1], freq)
    def deinit(self):
        pass
    def _op(self, op, arg=0):
        _silinx.i2c_op(self._key, op, arg)
        if op in ("write", "read"):
            return _bus("i2c%d" % self._key)
        if _silinx.bus_wait():
            _wait()
    def start(self):
        self._op("start")
    def stop(self):
        self._op("stop")
    def write(self, buf):
        n = 0
        for b in buf:
            if not self._op("write", b):
                break
            n += 1
        return n
    def readinto(self, buf, nack=True):
        for i in range(len(buf)):
            buf[i] = self._op("read", 0 if nack and i == len(buf) - 1 else 1)
    def _address(self, addr, read):
        self.start()
        if not self._op("write", (addr << 1) | read):
            self.stop()
            raise OSError(19)
    def writeto(self, addr, buf, stop=True):
        self._address(addr, 0)
        n = self.write(buf)
        if stop:
            self.stop()
        return n
    def writevto(self, addr, vector, stop=True):
        return self.writeto(addr, b"".join([bytes(x) for x in vector]), stop)
    def readfrom_into(self, addr, buf, stop=True):
        self._address(addr, 1)
        self.readinto(buf)
        if stop:
            self.stop()
    def readfrom(self, addr, nbytes, stop=True):
        b = bytearray(nbytes)
        self.readfrom_into(addr, b, stop)
        return bytes(b)
    def writeto_mem(self, addr, memaddr, buf, addrsize=8):
        self.writeto(addr, _mem(memaddr, addrsize) + bytes(buf))
    def readfrom_mem_into(self, addr, memaddr, buf, addrsize=8):
        self.writeto(addr, _mem(memaddr, addrsize), False)
        self.readfrom_into(addr, buf)
    def readfrom_mem(self, addr, memaddr, nbytes, addrsize=8):
        b = bytearray(nbytes)
        self.readfrom_mem_into(addr, memaddr, b, addrsize)
        return bytes(b)
    def scan(self):
        found = []
        for a in range(0x08, 0x78):
            self.start()
            ok = self._op("write", a << 1)
            self.stop()
            if ok:
                found.append(a)
        return found
class SoftI2C(I2C):
    def __init__(self, scl, sda, freq=400000, **kw):
        I2C.__init__(self, -1, scl, sda, freq)
_module("machine", Pin=Pin, UART=UART, Timer=Timer, PWM=PWM, ADC=ADC, SPI=SPI, SoftSPI=SoftSPI, I2C=I2C, SoftI2C=SoftI2C,
    freq=lambda *a: _CHIP["freq"], unique_id=lambda: b"silinx", reset=lambda: None)
_m = sys.modules["machine"]
for _k in ("RTC", "WDT", "Signal", "TouchPad", "DAC", "ADCBlock", "I2S", "I2CTarget", "SDCard", "bitstream", "bootloader", "deepsleep", "dht_readinto",
        "disable_irq", "enable_irq", "idle", "lightsleep", "reset_cause", "sleep", "soft_reset", "time_pulse_us", "wake_reason"):
    setattr(_m, _k, _no("machine." + _k))
for _k in ("mem8", "mem16", "mem32"):
    setattr(_m, _k, _NoMem(_k))
_t = _module("time", sleep=lambda s: _sleep_us(int(s * 1000000)), sleep_ms=lambda ms: _sleep_us(int(ms) * 1000), sleep_us=_sleep_us,
    ticks_us=lambda: _silinx.ticks_us(), ticks_ms=lambda: _silinx.ticks_us() // 1000, ticks_cpu=lambda: _silinx.ticks_us(),
    ticks_diff=lambda a, b: a - b, ticks_add=lambda a, b: a + b, time=lambda: _silinx.ticks_us() // 1000000, time_ns=lambda: _silinx.ticks_us() * 1000)
for _k in ("gmtime", "localtime", "mktime"):
    setattr(_t, _k, _no("time." + _k))
sys.modules["utime"] = _t
_seen = [0]
# (its variables watched, #7070: their names, the scheduler's; each one's value after a line, said as it changes, at the
# line's time: core/micropython-vars.js)
_wn = tuple(n for n in _silinx.watched().split(",") if n)
_wl = {}
def _watch(g):
    for k in _wn:
        v = g.get(k)
        t = type(v)
        s = str(int(v)) if t is int or t is bool else ""
        if _wl.get(k) != s:
            _wl[k] = s
            _silinx.var(k, s)
def _depth(f):
    n = 0
    while f is not None and f.f_code.co_filename == "<string>":
        n += 1
        f = f.f_back
    return n
def _dbg_stop(frame):
    # (a debugger's stop, #6619: its frames, the innermost first, and its globals as Python prints them; then it waits)
    st = []
    f = frame
    while f is not None and f.f_code.co_filename == "<string>":
        st.append(f.f_code.co_name + ":" + str(f.f_lineno))
        f = f.f_back
    g = []
    for k, v in frame.f_globals.items():
        if not k.startswith("_") and type(v) in (int, float, bool, str, bytes, bytearray, list, tuple, dict):
            r = repr(v)
            g.append(k + "=" + (r if len(r) <= 80 else r[:77] + "..."))
    _silinx.stop(chr(30).join(st), chr(30).join(g))
    _wait()
def _trace(frame, event, arg):
    file = frame.f_code.co_filename
    if file != "<string>":
        # (a module of the device's own files: its lines a time, #10772; no breakpoint nor variable watched there. The
        # firmware's modules and Silinx's take none)
        if file.lstrip("/") not in _own:
            return None
        if event == "line":
            _seen[0] = (frame.f_globals.get("__name__"), frame.f_lineno)
            if _silinx.line():
                _wait()
            if _timers:
                _due()
        return _trace
    if event == "line":
        if _wn:
            _watch(frame.f_globals)
        _seen[0] = frame.f_lineno
        if _silinx.debugging() and _silinx.at(frame.f_lineno, _depth(frame)):
            _dbg_stop(frame)
        if _silinx.line():
            _wait()
        if _timers:
            _due()
    elif event == "return" and _wn:
        _watch(frame.f_globals)
    return _trace
def _silinx_loop(n, c, module=None):
    if _seen[0] == (n if module is None else (module, n)):
        _seen[0] = 0
    else:
        if _wn:
            _watch(_pg)
        if _silinx.line():
            _wait()
        if _timers:
            _due()
    return c
import builtins
builtins._silinx_loop = _silinx_loop
def _input(prompt=""):
    # (a line typed to its console, as the board's REPL reads it; time passes while none is there, #5884)
    if prompt:
        print(prompt, end="")
    while True:
        l = _silinx.console_line()
        if l is not None:
            print(l)
            return l
        _sleep_us(1000)
builtins.input = _input
`;

// (a string's end: its quotes, single or triple, its escapes; i its opening quote)
function stringEnd(s, i) {
  const q = s[i], triple = s.startsWith(q.repeat(3), i), close = triple ? q.repeat(3) : q;
  for (let j = i + close.length; j < s.length; j++) {
    if (s[j] === '\\') j++;
    else if (s.startsWith(close, j)) return j + close.length;
    else if (!triple && s[j] === '\n') return j;
  }
  return s.length;
}

/** A program's `while` loops each a line's time a check of their condition (#5751): MicroPython's trace says a line only
 *  when the line changes, and a loop's check carries its body's last line, so a loop whose body is one line (`while not
 *  u.any(): pass`) took no time and never handed back to the scheduler. Each header `while C:` becomes `while
 *  _silinx_loop(N, (C)):`, N its line (its first check that line's own, every other a line's time, as CPython's trace
 *  says the header each time); on the same lines, the program's lines and errors unchanged. A module's (`module`, #10772) says its
 *  name too, a line's number being the program's as well. */
export function timeWhileLoops(program, module = false) {
  const s = String(program);
  let out = '', i = 0, line = 1, depth = 0, start = true, header = 0;
  while (i < s.length) {
    const c = s[i];
    if (start && depth === 0 && !header) {
      const m = /^[ \t]*while(?=[\s(\\])/.exec(s.slice(i, i + 200));
      if (m) { out += `${m[0]} _silinx_loop(${line}, (`; i += m[0].length; header = 1; start = false; continue; }
      if (!/[ \t\r\n]/.test(c)) start = false;
    }
    // (a string, a comment: as they are)
    const end = c === '"' || c === "'" ? stringEnd(s, i) : c === '#' ? (s.indexOf('\n', i) + 1 || s.length + 1) - 1 : i;
    if (end > i) { const t = s.slice(i, end); line += t.split('\n').length - 1; out += t; i = end; continue; }
    if (c === '\\' && s[i + 1] === '\n') { out += '\\\n'; i += 2; line++; continue; }
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth = Math.max(0, depth - 1);
    else if (c === '\n') { line++; if (depth === 0) start = true; }
    else if (c === ':' && header && depth === 0 && s[i + 1] !== '=') { out += module ? '), __name__):' : ')):'; i++; header = 0; continue; }
    out += c;
    i++;
  }
  return out;
}

// how the program waits for the scheduler once its time reached the target (_silinx.line() and sleep_us() say so): the
// Worker's blocking call, or JSPI's suspending one (#5658)
const WAITS = { worker: '_wait = _silinx.pause\n', jspi: 'import silinx_jspi\n_wait = silinx_jspi.wait\n' };

// a Raspberry Pi Pico 2's machine (#6644): MicroPython's RP2 port's over the same bridge, its pins GP0..GP29 (an int,
// "GP<n>", "LED" its GP25), Pin.toggle(), ADC's channels 0..3 (GP26..GP29) and 4 (its temperature sensor, read as 27 °C),
// I2C() its I2C(0) (its GPIOs, buses, their default pins and its 150 MHz its chip's, core/esp32-chips.js rp2350); its console read a character at a time (sys.stdin, select.poll: the RP2 port's USB console, the Pico's examples' uart)
const RP2 = `_WHO = "Pico 2"
def _rp2_id(id):
    if isinstance(id, Pin):
        return id.id
    if isinstance(id, str):
        if id == "LED":
            return 25
        if id[:2] == "GP" and id[2:].isdigit():
            id = int(id[2:])
        else:
            raise ValueError("unknown named pin \\"%s\\"" % id)
    if not 0 <= id <= 29:
        raise ValueError("invalid pin")
    return id
class _Rp2Pin(Pin):
    ALT = 4
    _made = {}
    _find = staticmethod(_rp2_id)
    def __repr__(self):
        # (one never set as the RP2350's reset leaves it: no function, its pull-down)
        mode, pull = Pin._set.get(self.id, (4, 1))
        return "Pin(GPIO%d, mode=%s%s%s)" % (self.id, {1: "IN", 3: "OUT", 7: "OPEN_DRAIN"}.get(mode, "ALT"), {1: ", pull=PULL_DOWN", 2: ", pull=PULL_UP", 3: ", pull=PULL_UP|PULL_DOWN"}.get(pull, ""), ", alt=31" if mode == 4 else "")
class _Rp2ADC:
    CORE_TEMP = 4
    def __init__(self, pin, **kw):
        p = pin.id if isinstance(pin, Pin) else _rp2_id(pin) if isinstance(pin, str) else pin
        if not isinstance(pin, Pin) and 0 <= p <= 4:
            p = 26 + p
        if p not in (26, 27, 28, 29, 30):
            raise ValueError("Pin doesn't have ADC capabilities")
        self._pin = p
    def read_u16(self):
        if self._pin == 30:
            return 14020
        return round(_adc_share(self._pin, 3.3) * 65535)
class _Rp2I2C(I2C):
    def __init__(self, id=0, scl=None, sda=None, freq=400000, **kw):
        I2C.__init__(self, id, scl, sda, freq)
_m.Pin = _Rp2Pin
_m.ADC = _Rp2ADC
_m.I2C = _Rp2I2C
for _k in ("TouchPad", "DAC", "ADCBlock", "SDCard", "wake_reason", "sleep"):
    delattr(_m, _k)
`;
// an Arduino Nano 33 BLE Rev2's machine (#10124): MicroPython v1.29.0's nrf port's (ports/nrf, modules/machine) over the same
// bridge, for ARDUINO_NANO_33_BLE_SENSE, its pins P0..P47 (P<32 + n> the chip's P1.n), by number or by name ('D2', 'A0',
// 'LED_BUILTIN', core/esp32-chips.js ESP32_BOARDS), where it differs from the ESP32's:
//   Pin      IN 0, OUT 1, PULL_DOWN 1, PULL_UP 3; no open drain; high(), low() (pin.c);
//   PWM      four at once, each its own frequency, its duty a percentage, started once it has both (pwm.c);
//   ADC      by pin or by channel, 8 bits, 0 to its 3.3 V (adc.c);
//   UART     UART(0, baudrate) alone, on TX and RX (uart.c); SPI on D13, D11, D12, at the nearest of its rates (spi.c);
//   I2C      I2C(0 or 1, scl, sda), at 100, 250 or 400 kHz (i2c.c);
//   Timer    1 to 4, its period in µs, run by start() and stop() (timer.c; Timer(0) its Bluetooth's); freq() none (modmachine.c).
const NRF = `_WHO = "Nano 33 BLE"
def _nid(p):
    if isinstance(p, Pin):
        return p.id
    if isinstance(p, str):
        p = _CHIP["names"].get(p, int(p[1:]) if p[:1] == "P" and p[1:].isdigit() else -1)
    if not isinstance(p, int) or p not in _CHIP["gpio"]:
        raise ValueError("not a valid pin identifier")
    return p
class _NrfPin(Pin):
    IN = 0
    OUT = 1
    PULL_DISABLED = 0
    PULL_DOWN = 1
    PULL_UP = 3
    _made = {}
    _find = staticmethod(_nid)
    def __init__(self, id, mode=None, pull=None, *, value=None):
        self.id = _nid(id)
        if mode is not None:
            self.init(mode, pull, value=value)
    def init(self, mode, pull=None, *, value=None):
        if value is not None:
            self.value(value)
        if mode not in (0, 1):
            raise ValueError("invalid pin mode: %d" % mode)
        # (the node's modes and pulls are the ESP32's: 1 an input, 3 an output; 1 a pull-down, 2 a pull-up)
        self._mode(3 if mode else 1, {1: 1, 3: 2}.get(pull, -1))
        if value is not None:
            self.value(value)
    def __repr__(self):
        mode, pull = Pin._set.get(self.id, (1, -1))
        return "Pin(%d, mode=%s, pull=%s)" % (self.id, "OUT" if mode == 3 else "IN", {1: "PULL_DOWN", 2: "PULL_UP"}.get(pull, "PULL_DISABLED"))
    def high(self):
        self.value(1)
    def low(self):
        self.value(0)
    def name(self):
        return "P%d" % self.id
    def port(self):
        return self.id // 32
    def pin(self):
        return self.id
for _k in ("OPEN_DRAIN", "toggle"):
    delattr(Pin, _k)
_NrfPin.board = _SilinxModule()
for _k in _CHIP["names"]:
    setattr(_NrfPin.board, _k, _NrfPin(_CHIP["names"][_k]))
class _NrfPWM:
    # (the four devices: each its frequency and its four channels', [pin, duty of 65535 or None, its kind, its value])
    _dev = [None] * 4
    def __init__(self, pin=None, *, freq=-1, duty=-1, duty_u16=-1, duty_ns=-1, invert=-1, device=-1, channel=-1):
        if pin is None:
            raise ValueError("Pin missing")
        n = _nid(pin)
        if device == -1:
            if None not in _NrfPWM._dev:
                raise ValueError("all PWM devices in use")
            device = _NrfPWM._dev.index(None)
            channel = 0
        elif not 0 <= device < 4:
            raise ValueError("invalid PWM id")
        if _NrfPWM._dev[device] is None:
            _NrfPWM._dev[device] = [0, [None] * 4]
        self._d = _NrfPWM._dev[device]
        self._c = self._d[1][channel if 0 <= channel < 4 else 0] = [n, "", 0, 0]
        self._set(freq, duty, duty_u16, duty_ns, invert)
    def init(self, *, freq=-1, duty=-1, duty_u16=-1, duty_ns=-1, invert=-1):
        self._set(freq, duty, duty_u16, duty_ns, invert)
    def _set(self, freq=-1, duty=-1, duty_u16=-1, duty_ns=-1, invert=-1):
        if freq != -1:
            if freq > 16000000 // 3 or freq <= 125000 // 32768:
                raise ValueError("frequency out of range")
            self._d[0] = freq
        for k, v in (("%", duty), ("u16", duty_u16), ("ns", duty_ns)):
            if v != -1:
                self._c[1] = k
                self._c[2] = v
        if invert != -1:
            self._c[3] = 1 if invert else 0
        f = self._d[0]
        if not f or not self._c[1]:
            return
        for c in self._d[1]:
            if c and c[1]:
                u = c[2] * 65535 // 100 if c[1] == "%" else c[2] if c[1] == "u16" else c[2] * f * 65535 // 1000000000
                u = max(0, min(65535, u))
                _silinx.pwm(c[0], f, 65535 - u if c[3] else u)
    def deinit(self):
        # (stopped, its device not given back)
        for c in self._d[1]:
            if c and c[1]:
                _silinx.pwm(c[0], 0, 0)
    def freq(self, f=None):
        if f is None:
            return self._d[0]
        self._set(freq=f)
    def duty(self, d=None):
        if d is None:
            return {"%": self._c[2], "u16": self._c[2] * 100 // 65535}.get(self._c[1], -1)
        self._set(duty=d)
    def duty_u16(self, d=None):
        if d is None:
            return {"u16": self._c[2], "%": self._c[2] * 65535 // 100}.get(self._c[1], -1)
        self._set(duty_u16=d)
    def duty_ns(self, d=None):
        if d is None:
            return self._c[2] if self._c[1] == "ns" else -1
        self._set(duty_ns=d)
class _NrfADC:
    def __init__(self, id=-1):
        if isinstance(id, int):
            if not 0 <= id < 8:
                raise ValueError("ADC doesn't exist")
            self._pin = _CHIP["adc"][id]
        else:
            self._pin = _nid(id)
            if self._pin not in _CHIP["adc"]:
                raise ValueError("invalid Pin for ADC")
    def value(self):
        return min(255, round(_adc_share(self._pin, 3.3) * 256))
    def read_u16(self):
        return self.value() * 257
    battery_level = _no("ADC.battery_level")
class _NrfUART(UART):
    def __init__(self, id, baudrate, *, timeout=1, timeout_char=1):
        if id != 0:
            raise ValueError("UART doesn't exist")
        if not 1200 <= baudrate <= 1000000:
            raise ValueError("UART baudrate not supported")
        self.id = 0
        _silinx.uart_init(0, baudrate // 400 * 400, 8, -1, 1, 35, 42)
    def init(self):
        pass
class _NrfSPI(SPI):
    def __init__(self, id, baudrate=1000000, *, polarity=0, phase=0, bits=8, firstbit=0, sck=None, mosi=None, miso=None):
        if id not in _CHIP["spi"]:
            raise ValueError("SPI doesn't exist")
        self.id = id
        self._key = id
        # (its pins only when the three are given)
        self._pins = _CHIP["spi"][id] if None in (sck, mosi, miso) else (_nid(sck), _nid(mosi), _nid(miso))
        self._was = [1000000, 0, 0, 0]
        self.init(baudrate, polarity=polarity, phase=phase, firstbit=firstbit)
    def init(self, baudrate=-1, *, polarity=-1, phase=-1, bits=-1, firstbit=-1):
        w = self._was
        for i, v in enumerate((baudrate, polarity, phase, firstbit)):
            if v != -1:
                w[i] = v
        # (the first of its rates that is not below)
        for r in (125000, 250000, 500000, 1000000, 2000000, 4000000, 8000000, 16000000, 32000000):
            if w[0] <= r:
                break
        else:
            r = 1000000
        w[0] = r
        SPI.init(self, r, w[1], w[2], 8, w[3], *self._pins)
class _NrfI2C(I2C):
    def __init__(self, id, scl, sda, *, freq=400000, timeout=50000):
        if id not in _CHIP["i2c"]:
            raise ValueError("I2C doesn't exist")
        I2C.__init__(self, id, _nid(scl), _nid(sda), 100000 if freq <= 150000 else 250000 if freq < 320000 else 400000)
class _NrfTimer:
    ONESHOT = 0
    PERIODIC = 1
    # (each timer's: [its entry of _timers, its count while stopped])
    _on = {}
    def __init__(self, id=-1, *, period=1000000, mode=1, callback=None):
        if id not in (0, 1, 2, 3, 4):
            raise ValueError("Timer doesn't exist")
        if id == 0:
            raise ValueError("Timer reserved by Bluetooth LE stack")
        if callback is not None and not callable(callback):
            raise ValueError("callback must be a function")
        self.id = id
        self._p = period
        self.stop()
        self._e = [0, period if mode else 0, callback or (lambda t: None), self]
        _NrfTimer._on[id] = [self._e, 0]
    def start(self):
        e, n = _NrfTimer._on[self.id]
        if e not in _timers:
            e[0] = _silinx.now_us() + self._p - n
            _timers.append(e)
    def stop(self):
        s = _NrfTimer._on.get(self.id)
        if s and s[0] in _timers:
            s[1] = self.period()
            _timers.remove(s[0])
    def period(self):
        e, n = _NrfTimer._on[self.id]
        return int(self._p - (e[0] - _silinx.now_us())) if e in _timers else n
    time = period
    deinit = stop
def _nrf_freq(*a):
    # (as the board's: it has none)
    raise NotImplementedError
_pid = _nid
_m.Pin = _NrfPin
_m.PWM = _NrfPWM
_m.ADC = _NrfADC
_m.UART = _NrfUART
_m.SPI = _NrfSPI
_m.I2C = _NrfI2C
_m.Timer = _NrfTimer
_m.freq = _nrf_freq
for _k in ("Temp", "RTCounter", "info"):
    setattr(_m, _k, _no("machine." + _k))
for _k in ("TouchPad", "DAC", "ADCBlock", "I2S", "I2CTarget", "SDCard", "SoftSPI", "bitstream", "dht_readinto", "wake_reason"):
    delattr(_m, _k)
`;
// its console read a character at a time, sys.stdin and select.poll (a Pico 2's, #6644; every ESP32's, #9643, a networked
// one's umqtt.simple's frames read from it, #9038)
const STDIN = `class _SilinxStdin:
    # (its console a character at a time, as a port's sys.stdin: a line typed, its end too when typed)
    def __init__(self):
        self._b = ""
    def _fill(self):
        if not self._b:
            l = _silinx.console_raw()
            if l is not None:
                self._b = l
        return len(self._b)
    def read(self, n=-1):
        while not self._fill():
            _sleep_us(1000)
        if n < 0:
            n = len(self._b)
        got, self._b = self._b[:n], self._b[n:]
        return got
    def readline(self):
        got = ""
        while not got.endswith("\\n"):
            got += self.read(1)
        return got
_stdin = _SilinxStdin()
_sys = _SilinxModule()
for _k in dir(sys):
    if _k[0] != "_":
        setattr(_sys, _k, getattr(sys, _k))
_sys.stdin = _stdin
sys.modules["sys"] = _sys
class _SilinxPoll:
    def __init__(self):
        self._r = []
    def register(self, obj, mask=1):
        self._r.append((obj, mask))
    def unregister(self, obj):
        self._r = [x for x in self._r if x[0] is not obj]
    def modify(self, obj, mask):
        self.unregister(obj)
        self.register(obj, mask)
    def poll(self, timeout=-1):
        end = None if timeout is None or timeout < 0 else _silinx.now_us() + timeout * 1000
        while True:
            got = [(o, 1) for o, m in self._r if o is _stdin and m & 1 and o._fill()]
            if got or (end is not None and _silinx.now_us() >= end):
                return got
            _sleep_us(1000)
    def ipoll(self, timeout=-1, flags=0):
        return iter(self.poll(timeout))
_module("select", poll=_SilinxPoll, POLLIN=1, POLLOUT=4, POLLERR=8, POLLHUP=16)
`;
// each MicroPython port's machine beyond the ESP32's (MODULES)
const PORTS = { esp32: STDIN + ASYNCIO_SETUP, esp8266: ESP8266 + STDIN + ASYNCIO_SETUP, rp2: RP2 + STDIN + ASYNCIO_SETUP, nrf: NRF + STDIN + ASYNCIO_SETUP, microbit: microbitModules() };

// the node's other files written on its file system, its modules' while loops timed, and its modules' names (_own: _trace's)
const isPy = f => /\.py$/i.test(f.name);
const ownModules = files => `${nodeFilesSetup(files.map(f => (isPy(f) ? { ...f, data: timeWhileLoops(textOf(f.data), true) } : f)))}_own = ${files.some(isPy) ? `{${files.filter(isPy).map(f => JSON.stringify(f.name)).join(', ')}}` : 'set()'}\n`;

/** The Python run before the program: its chip's description (`chip`, core/esp32-chips.js: an ESP32's when none, #6645),
 *  the modules (`port` their MicroPython port's: esp32, a Pico 2's rp2, #6644, a micro:bit's microbit, #6646:
 *  core/microbit-python.js), the node's other files written on its file
 *  system (`files`, written in no time, #6098: core/micropython-files.js; its modules' lines a time each, #10772), and the program itself run traced (`exec`'s frame: a line, a
 *  time; a `while` loop's check a line too: timeWhileLoops); `backend` how it waits ('worker', 'jspi'); `network`: Silinx's
 *  `network` and `umqtt.simple` too, the Pico W's (#9038: core/micropython-net.js). */
export const esp32Prelude = (program, backend = 'worker', files = [], chip = null, port = 'esp32', network = false) => [chipPython(chip ?? esp32Chip()), MODULES, PORTS[port] ?? '',
  WAITS[backend], network ? NETWORK_SETUP : '', ownModules(files ?? [])].join('') + `_pg = {"__name__": "__main__"}
sys.settrace(_trace)
try:
    exec(${JSON.stringify(timeWhileLoops(program))}, _pg)
finally:
    sys.settrace(None)
`;
