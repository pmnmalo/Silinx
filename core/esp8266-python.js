// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An ESP8266's `machine` (#10123, docs/SPECIFICATION.md, The ESP8266), over the ESP32 node's (core/esp32-python.js: the same
// bridge, the same time), as MicroPython v1.29.0's esp8266 port has it (ports/esp8266), where it differs from the ESP32's:
//   Pin      IN 0, OUT 1, OPEN_DRAIN 2, PULL_UP 1 and no PULL_DOWN; no names; Pin(16) takes no pull (machine_pin.c);
//   PWM      one frequency for every pin, 1 to 1000 Hz (another is the nearest), 500 at first, the duty 0 to 1023, not on
//            GPIO1, GPIO3 and GPIO16 (machine_pwm.c, esppwm.c);
//   ADC      ADC(0) alone, 0 to 1.0 V at the chip as 0 to 1024 (machine_adc.c), its board's divider before it (`adcFull`,
//            core/esp32-chips.js); ADC(1), its supply's voltage, not simulated;
//   UART     UART(0) on GPIO1 and GPIO3, or on GPIO15 and GPIO13; UART(1) sends only, on GPIO2 (machine_uart.c);
//   I2C      SoftI2C, no bus number (modmachine.c); SPI(1) alone, on GPIO14, 13 and 12, only its baudrate, polarity and
//            phase chosen, its rate one its divider makes (machine_spi.c);
//   freq()   80 or 160 MHz (modmachine.c).
// Isomorphic module, no imports.

/** The Python after the ESP32's modules (PORTS.esp8266). */
export const ESP8266 = `_WHO = "ESP8266"
class _E8Pin(Pin):
    IN = 0
    OUT = 1
    OPEN_DRAIN = 2
    PULL_UP = 1
    def __init__(self, id, mode=-1, pull=None, *, value=None):
        id = _pid(id)
        if id not in _CHIP["gpio"]:
            raise ValueError("invalid pin")
        self.id = id
        if mode != -1:
            self.init(mode, pull, value=value)
    def init(self, mode, pull=None, *, value=None):
        if self.id == 16 and pull:
            raise ValueError("Pin(16) doesn't support pull")
        # (the node's modes are the ESP32's: 1 an input, 3 an output, 7 an open drain; its pull-up 2)
        _silinx.pin_mode(self.id, {0: 1, 1: 3, 2: 7}.get(mode, 1), 2 if pull else -1)
        if value is not None:
            self.value(value)
class _E8PWM:
    # (every PWM made, by its pin: their frequency is one)
    _f = 500
    _on = {}
    def __init__(self, dest, freq=-1, duty=-1, duty_u16=-1, duty_ns=-1):
        self._pin = _E8Pin(dest).id
        self._d = 0
        self.init(freq, duty, duty_u16, duty_ns)
    def init(self, freq=-1, duty=-1, duty_u16=-1, duty_ns=-1):
        if self._pin in (1, 3, 16) or self._pin in (9, 10):
            raise ValueError("PWM not supported on pin %d" % self._pin)
        _E8PWM._on[self._pin] = self
        if freq != -1:
            _E8PWM._f = max(1, min(1000, int(freq)))
        # (as its init() reckons them: duty_u16 of 1000, duty_ns of a millionth)
        if duty != -1:
            self._set(duty)
        if duty_u16 != -1:
            self._set(duty_u16 * 1000 // 65535)
        if duty_ns != -1:
            self._set(duty_ns * _E8PWM._f // 1000000)
        self._start()
    def _set(self, d):
        self._d = max(0, min(1023, int(d)))
    def _start(self):
        for p in _E8PWM._on:
            _silinx.pwm(p, _E8PWM._f, _E8PWM._on[p]._d * 65535 // 1023)
    def deinit(self):
        if _E8PWM._on.pop(self._pin, None):
            _silinx.pwm(self._pin, 0, 0)
    def freq(self, f=None):
        if f is None:
            return _E8PWM._f
        _E8PWM._f = max(1, min(1000, int(f)))
        self._start()
    def _duty(self, d):
        _E8PWM._on[self._pin] = self
        self._set(d)
        self._start()
    def duty(self, d=None):
        if d is None:
            return self._d
        self._duty(d)
    def duty_u16(self, d=None):
        if d is None:
            return self._d * 65535 // 1024
        self._duty(d * 1024 // 65535)
    def duty_ns(self, d=None):
        if d is None:
            return self._d * 976563 // _E8PWM._f
        self._duty(d * _E8PWM._f // 976562)
class _E8ADC:
    def __init__(self, id):
        if not isinstance(id, int):
            raise TypeError("can't convert %s to int" % type(id).__name__)
        if id == 1:
            _no("machine.ADC(1)", "its supply's voltage not simulated")()
        if id != 0:
            raise ValueError("ADC(%d) doesn't exist" % id)
    def read(self):
        return round(_adc_share("A0", _CHIP.get("adcFull", 1.0)) * 1024)
    def read_u16(self):
        return self.read() * 65535 // 1024
class _E8UART(UART):
    def init(self, baudrate=115200, bits=8, parity=None, stop=1, tx=None, rx=None, **kw):
        t = 1 if tx is None else _pid(tx)
        r = 3 if rx is None else _pid(rx)
        if (t, r) not in ((1, 3), (15, 13)):
            raise ValueError("invalid tx/rx")
        if self.id == 1:
            t, r = 2, -1
        _silinx.uart_init(self.id, baudrate, bits, -1 if parity is None else parity, stop, t, r)
    def read(self, n=-1):
        if self.id == 1:
            raise OSError("UART(1) can't read")
        return UART.read(self, n)
    def readline(self):
        if self.id == 1:
            raise OSError("UART(1) can't read")
        return UART.readline(self)
class _E8SPI(SPI):
    def __init__(self, id, baudrate=80000000, polarity=0, phase=0):
        if id != 1:
            raise ValueError
        self.id = id
        self._key = id
        self._was = (80000000, 0, 0)
        self.init(baudrate, polarity, phase)
    def init(self, baudrate=None, polarity=None, phase=None):
        b, po, ph = [w if x is None else x for x, w in zip((baudrate, polarity, phase), self._was)]
        if b != 80000000:
            if b > 40000000 or b < 1:
                raise ValueError("impossible baudrate")
            div = 40000000 // b
            pre = min(div, 8192)
            cnt = div // pre * 2
            if cnt > 64:
                raise ValueError("impossible baudrate")
            b = 80000000 // (pre * cnt)
        self._was = (b, po, ph)
        SPI.init(self, b, po, ph)
def _e8_freq(*a):
    if a:
        if a[0] // 1000000 not in (80, 160):
            raise ValueError("frequency can only be either 80Mhz or 160MHz")
        _CHIP["freq"] = a[0] // 1000000 * 1000000
        return None
    return _CHIP["freq"]
_m.Pin = _E8Pin
_m.PWM = _E8PWM
_m.ADC = _E8ADC
_m.UART = _E8UART
_m.SPI = _E8SPI
_m.I2C = SoftI2C
_m.freq = _e8_freq
# (its console on UART(0) given up, os.dupterm(None, 1): the node's console is on no UART, so nothing to give up)
import os
_os = _SilinxModule()
for _k in dir(os):
    if _k[0] != "_":
        setattr(_os, _k, getattr(os, _k))
def _e8_dupterm(stream, index=0):
    if stream is not None:
        _no("os.dupterm")()
_os.dupterm = _e8_dupterm
sys.modules["os"] = _os
for _k in ("TouchPad", "DAC", "ADCBlock", "I2S", "I2CTarget", "SDCard", "bootloader", "wake_reason"):
    delattr(_m, _k)
`;
