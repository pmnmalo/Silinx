// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A micro:bit node's MicroPython, its input and output (#6646's phase 3), run after `microbit` (core/microbit-python.js)
// and the ESP32's machine (core/esp32-python.js), whose UART, SoftI2C and SoftSPI it drives on the edge connector's pins:
//   - microbit's uart (USB, its console, unless its tx and rx pins are given), i2c (P19 SCL, P20 SDA by default) and spi
//     (P13 SCLK, P15 MOSI, P14 MISO), as the micro:bit port's (microbit_uart.c, microbit_i2c.c, microbit_spi.c);
//   - music (modmusic.c: its notes' periods, tempo, articulation and built-in tunes, modmusictunes.c), on pin0 as its PWM
//     (12.5 % high) and on the speaker (its tone, the node's), wait=False by a timer; speaker, set_volume;
//   - the microphone (its level the node's sensor SOUND, its events LOUD and QUIET), SoundEvent;
//   - radio (modradio.c: its configuration, its packets through the air the run's micro:bits share, core/microbit-radio.js);
//   - audio and Sound named, their sound expressions not played (said so).
//
// Isomorphic ES module, no DOM, no imports.

// the built-in tunes (modmusictunes.c), their notes as MicroPython writes them
const TUNES = {
  DADADADUM: 'r4:2 g g g eb:8 r:2 f f f d:8',
  ENTERTAINER: 'd4:1 d# e c5:2 e4:1 c5:2 e4:1 c5:3 c:1 d d# e c d e:2 b4:1 d5:2 c:4',
  PRELUDE: 'c4:1 e g c5 e g4 c5 e c4 e g c5 e g4 c5 e c4 d g d5 f g4 d5 f c4 d g d5 f g4 d5 f b3 d4 g d5 f g4 d5 f b3 d4 g d5 f g4 d5 f c4 e g c5 e g4 c5 e c4 e g c5 e g4 c5 e',
  ODE: 'e4 e f g g f e d c c d e e:6 d:2 d:8 e:4 e f g g f e d c c d e d:6 c:2 c:8',
  NYAN: 'f#5:2 g# c#:1 d#:2 b4:1 d5:1 c# b4:2 b c#5 d d:1 c# b4:1 c#5:1 d# f# g# d# f# c# d b4 c#5 b4 d#5:2 f# g#:1 d# f# c# d# b4 d5 d# d c# b4 c#5 d:2 b4:1 c#5 d# f# c# d c# b4 '
    + 'c#5:2 b4 c#5 b4 f#:1 g# b:2 f#:1 g# b c#5 d# b4 e5 d# e f# b4:2 b f#:1 g# b f# e5 d# c# b4 f# d# e f# b:2 f#:1 g# b:2 f#:1 g# b b c#5 d# b4 f# g# f# b:2 b:1 a# b f# g# b e5 d# e f# b4:2 c#5',
  RINGTONE: 'c4:1 d e:2 g d:1 e f:2 a e:1 f g:2 b c5:4',
  FUNK: 'c2:2 c d# c:1 f:2 c:1 f:2 f# g c c g c:1 f#:2 c:1 f#:2 f d#',
  BLUES: 'c2:2 e g a a# a g e c2:2 e g a a# a g e f a c3 d d# d c a2 c2:2 e g a a# a g e g b d3 f f2 a c3 d# c2:2 e g e g f e d',
  BIRTHDAY: 'c4:3 c:1 d:4 c:4 f e:8 c:3 c:1 d:4 c:4 g f:8 c:3 c:1 c5:4 a4 f e d a#:3 a#:1 a:4 f g f:8',
  WEDDING: 'c4:4 f:3 f:1 f:8 c:4 g:3 e:1 f:8 c:4 f:3 a:1 c5:4 a4:3 f:1 f:4 e:3 f:1 g:8',
  FUNERAL: 'c3:4 c:3 c:1 c:4 d#:3 d:1 d:3 c:1 c:3 b2:1 c3:4',
  PUNCHLINE: 'c4:3 g3:1 f# g g#:3 g r b c4',
  PYTHON: 'd5:1 b4 r b b a# b g5 r d d r b4 c5 r c c r d e:5 c:1 a4 r a a g# a f#5 r e e r c b4 r b b r c5 d:5 d:1 b4 r b b a# b b5 r g g r d c# r a a r a a:5 g:1 f#:2 a:1 a g# a e:2 a:1 a g# a d r c# d r c# d:2 r:3',
  BADDY: 'c3:3 r d:2 d# r c r f#:8',
  CHASE: 'a4:1 b c5 b4 a:2 r a:1 b c5 b4 a:2 r a:2 e5 d# e f e d# e b4:1 c5 d c b4:2 r b:1 c5 d c b4:2 r b:2 e5 d# e f e d# e',
  BA_DING: 'b5:1 e6:3',
  WAWAWAWAA: 'e3:3 r:1 d#:3 r:1 d:4 r:1 c#:8',
  JUMP_UP: 'c5:1 d e f g',
  JUMP_DOWN: 'g5:1 f e d c',
  POWER_UP: 'g4:1 c5 e g:2 e:1 g:3',
  POWER_DOWN: 'g5:1 d# c g4:2 b:1 c5:3',
};
/** The built-in tunes' names and their notes' counts (the tests'). */
export const TUNE_LENGTHS = Object.fromEntries(Object.entries(TUNES).map(([k, v]) => [k, v.split(' ').length]));

const IO = `class _Uart:
    ODD = 1
    EVEN = 0
    def __init__(self):
        self._u = None
        self._usb = bytearray()
    def init(self, baudrate=9600, bits=8, parity=None, stop=1, *, pins=None, tx=None, rx=None):
        if pins is not None:
            tx, rx = pins
        if tx is None and rx is None:
            self._u = None
            return
        if tx is None or rx is None:
            raise ValueError("uart.init: Silinx's micro:bit takes both tx and rx, or neither (USB)")
        for p in (tx, rx):
            p._take("uart")
        self._u = UART(1, baudrate, bits, parity, stop, tx=tx._n, rx=rx._n)
    def _fill(self):
        l = _silinx.console_line()
        if l is not None:
            self._usb.extend((l + "\\n").encode())
    def any(self):
        if self._u:
            return self._u.any()
        self._fill()
        return len(self._usb)
    def read(self, n=-1):
        if self._u:
            return self._u.read(n)
        self._fill()
        if not self._usb:
            return None
        k = len(self._usb) if n is None or n < 0 else min(n, len(self._usb))
        got = bytes(self._usb[:k])
        self._usb = self._usb[k:]
        return got
    def readline(self):
        if self._u:
            return self._u.readline()
        self._fill()
        k = self._usb.find(b"\\n")
        return self.read(len(self._usb) if k < 0 else k + 1)
    def readinto(self, buf, nbytes=-1):
        got = self.read(len(buf) if nbytes < 0 else nbytes)
        if got is None:
            return None
        for i in range(len(got)):
            buf[i] = got[i]
        return len(got)
    def write(self, buf):
        if self._u:
            return self._u.write(buf)
        b = buf.encode() if isinstance(buf, str) else bytes(buf)
        print(str(b, "utf-8"), end="")
        return len(b)
class _I2c:
    def __init__(self):
        self._b = None
    def init(self, freq=100000, sda=None, scl=None):
        scl = _pins[19] if scl is None else scl
        sda = _pins[20] if sda is None else sda
        scl._take("i2c")
        sda._take("i2c")
        self._b = SoftI2C(scl=scl._n, sda=sda._n, freq=freq)
    def _bus(self):
        if self._b is None:
            self.init()
        return self._b
    def scan(self):
        return self._bus().scan()
    def read(self, addr, n, repeat=False):
        return self._bus().readfrom(addr, n, not repeat)
    def write(self, addr, buf, repeat=False):
        self._bus().writeto(addr, buf, not repeat)
class _Spi:
    def __init__(self):
        self._b = None
    def init(self, baudrate=1000000, bits=8, mode=0, *, sclk=None, mosi=None, miso=None):
        pins = [_pins[13] if sclk is None else sclk, _pins[15] if mosi is None else mosi, _pins[14] if miso is None else miso]
        for p in pins:
            p._take("spi")
        self._b = SoftSPI(baudrate, (mode >> 1) & 1, mode & 1, bits, 0, sck=pins[0]._n, mosi=pins[1]._n, miso=pins[2]._n)
    def _bus(self):
        if self._b is None:
            raise ValueError("SPI not initialised")
        return self._b
    def write(self, buf):
        self._bus().write(buf)
    def read(self, nbytes, write=0):
        if nbytes < 0:
            raise ValueError("invalid number of bytes")
        return self._bus().read(nbytes, write)
    def write_readinto(self, out, into):
        if len(out) != len(into):
            raise ValueError("write and read buffers must be the same length")
        self._bus().write_readinto(out, into)
class _Speaker:
    def __init__(self):
        self._on = True
    def on(self):
        self._on = True
    def off(self):
        self._on = False
        _tone(0)
    def is_on(self):
        return self._on
speaker = _Speaker()
_volume = [255]
def _set_volume(v):
    _volume[0] = max(0, min(255, int(v)))
_hz = [0]
def _tone(hz):
    hz = hz if speaker._on else 0
    if hz != _hz[0]:
        _hz[0] = hz
        _silinx.tone(hz)
_NOTE_P = (2273, 2025, 3822, 3405, 3034, 2863, 2551)
_SHARP_P = (2145, 0, 3608, 3214, 0, 2703, 2408)
class _Music:
    def __init__(self):
        self.reset()
        self._anim = None
    def reset(self):
        self._bpm = 120
        self._ticks = 4
        self._octave = 4
        self._duration = 4
    def set_tempo(self, *, ticks=0, bpm=0):
        if ticks:
            self._ticks = ticks
        if bpm:
            self._bpm = bpm
    def get_tempo(self):
        return (self._ticks, self._bpm)
    def _note(self, s):
        # [NOTE](#|b)(octave)(:length): its frequency (0 a rest) and its ticks
        s = str(s)
        i = (ord(s[0]) & 0x1f) - 1
        k = 1
        sharp = False
        if k < len(s) and s[k] in "#b":
            if s[k] == "#":
                sharp = True
            elif i < 7:
                i = (i - 1) % 7
                sharp = True
            k += 1
        if k < len(s) and s[k].isdigit():
            self._octave = int(s[k])
            k += 1
        if k < len(s) and s[k] == ":":
            self._duration = int(s[k + 1:k + 3]) if s[k + 1:k + 3].isdigit() else int(s[k + 1])
        if i >= 7:
            return 0, self._duration
        p = (_SHARP_P if sharp else _NOTE_P)[i]
        if p == 0:
            p = _NOTE_P[(i + 1) % 7]
        o = self._octave - 4
        p = p >> o if o > 0 else p << -o
        return 1000000 // p, self._duration
    def _out(self, pin, hz):
        if pin is not None:
            _silinx.pwm(pin._n, hz, 8192 if hz else 0)
        _tone(hz)
    def _steps(self, notes, pin):
        ms_tick = 60000 // self._bpm // self._ticks
        for n in notes:
            hz, d = self._note(n)
            yield hz, max(10, ms_tick * d - 10)
            yield 0, 10
    def _run(self, steps, pin, wait, loop):
        self.stop(pin)
        if wait:
            while True:
                for hz, ms in steps():
                    self._out(pin, hz)
                    _sleep_us(ms * 1000)
                if not loop:
                    break
            return
        it = [steps()]
        def step(entry):
            try:
                hz, ms = next(it[0])
            except StopIteration:
                if loop:
                    it[0] = steps()
                    return step(entry)
                if entry in _timers:
                    _timers.remove(entry)
                self._anim = None
                return
            self._out(pin, hz)
            # (its next note after this one's time: a one-shot timer again)
            entry[0] = _silinx.now_us() + ms * 1000
            if entry not in _timers:
                _timers.append(entry)
        self._anim = [0, 0, step, None]
        self._anim[3] = self._anim
        step(self._anim)
    def play(self, music, pin=_pins[0], wait=True, loop=False):
        notes = [music] if isinstance(music, str) else list(music)
        self._octave = 4
        self._duration = 4
        if pin is not None:
            pin._take("music")
        self._run(lambda: self._steps(notes, pin), pin, wait, loop)
    def pitch(self, frequency, duration=-1, pin=_pins[0], wait=True):
        if frequency < 0 or frequency > 1000000:
            raise ValueError("invalid pitch")
        if pin is not None:
            pin._take("music")
        if duration < 0:
            self.stop(pin)
            self._out(pin, frequency)
            return
        def steps():
            yield frequency, duration
            yield 0, 0
        self._run(steps, pin, wait, False)
    def stop(self, pin=_pins[0]):
        if self._anim is not None:
            if self._anim in _timers:
                _timers.remove(self._anim)
            self._anim = None
        self._out(pin, 0)
_music = _Music()
_mod_music = _module("music", play=_music.play, pitch=_music.pitch, stop=_music.stop, reset=_music.reset,
    set_tempo=_music.set_tempo, get_tempo=_music.get_tempo)
${Object.entries(TUNES).map(([k, v]) => `_mod_music.${k} = ${JSON.stringify(v.split(' '))}`).join('\n')}
class SoundEvent:
    def __init__(self, name):
        self._name = name
    def __repr__(self):
        return "SoundEvent('%s')" % self._name
SoundEvent.QUIET = SoundEvent("quiet")
SoundEvent.LOUD = SoundEvent("loud")
SoundEvent.CLAP = SoundEvent("clap")
_EVENTS = {"quiet": SoundEvent.QUIET, "loud": SoundEvent.LOUD, "clap": SoundEvent.CLAP}
class _Microphone:
    def sound_level(self):
        return int(_silinx.sense("SOUND"))
    def current_event(self):
        return _EVENTS[_silinx.sound_event()]
    def is_event(self, event):
        return _silinx.sound_event() == event._name
    def was_event(self, event):
        return _silinx.sound_was(event._name)
    def get_events(self):
        g = _silinx.sound_events()
        return tuple([_EVENTS[x] for x in g.split(",")]) if g else ()
    def set_threshold(self, event, value):
        if event is not SoundEvent.LOUD and event is not SoundEvent.QUIET:
            raise ValueError("invalid sound")
        _silinx.sound_threshold(event._name, int(value))
class Sound:
    GIGGLE = "giggle"
    HAPPY = "happy"
    HELLO = "hello"
    MYSTERIOUS = "mysterious"
    SAD = "sad"
    SLIDE = "slide"
    SOARING = "soaring"
    SPRING = "spring"
    TWINKLE = "twinkle"
    YAWN = "yawn"
def _audio_play(source, wait=True, pin=None, return_pin=None):
    raise NotImplementedError("audio.play: Silinx's micro:bit plays music and pitches, not sounds nor audio frames")
_module("audio", play=_audio_play, is_playing=lambda: False, stop=lambda: None)
_uart = _Uart()
import builtins
_print_usb = builtins.print
def _print(*args, sep=" ", end="\\n", file=None):
    # (the REPL's output on the uart's pins once it is moved there, as the board's; on USB, its console, again after uart.init())
    if _uart._u is None or file is not None:
        if file is None:
            return _print_usb(*args, sep=sep, end=end)
        return _print_usb(*args, sep=sep, end=end, file=file)
    _uart._u.write((sep.join([str(a) for a in args]) + end).encode())
builtins.print = _print
_input_usb = builtins.input
def _input(prompt=""):
    # (its input read from the pins too, echoed there, as the REPL's)
    if _uart._u is None:
        return _input_usb(prompt)
    if prompt:
        _uart.write(prompt)
    l = b""
    while not l.endswith(b"\\n"):
        got = _uart.readline()
        if got:
            l += got
        else:
            _sleep(1)
    s = str(l, "utf-8").rstrip("\\r\\n")
    _uart.write(s + "\\n")
    return s
builtins.input = _input
for _k, _v in (("uart", _uart), ("i2c", _I2c()), ("spi", _Spi()), ("speaker", speaker), ("set_volume", _set_volume),
        ("microphone", _Microphone()), ("SoundEvent", SoundEvent), ("Sound", Sound)):
    setattr(_mb, _k, _v)
_RADIO = {"length": 32, "queue": 3, "channel": 7, "power": 6, "address": 0x75626974, "group": 0, "data_rate": 0}
_RANGES = {"length": (1, 251), "queue": (1, 254), "channel": (0, 83), "power": (0, 7), "group": (0, 255), "data_rate": (0, 2)}
_radio = {"on": False, "cfg": dict(_RADIO)}
def _radio_push():
    c = _radio["cfg"]
    _silinx.radio_state(1 if _radio["on"] else 0, c["queue"], c["length"])
    if _radio["on"]:
        _silinx.radio_config(c["channel"], c["group"], c["address"], c["data_rate"], c["power"])
    else:
        _silinx.radio_config(-1, 0, 0, 0, 0)
def _radio_config(*args, **kw):
    if args:
        raise TypeError("arguments must be keywords")
    for k in kw:
        if k not in _RADIO:
            raise ValueError("unknown argument '%s'" % k)
        r = _RANGES.get(k)
        if r and not r[0] <= kw[k] <= r[1]:
            raise ValueError("value out of range for argument '%s'" % k)
    _radio["cfg"].update(kw)
    _radio_push()
def _radio_on():
    _radio["on"] = True
    _radio_push()
def _radio_off():
    _radio["on"] = False
    _radio_push()
def _radio_reset():
    _radio["cfg"] = dict(_RADIO)
    _radio_push()
def _radio_ready():
    if not _radio["on"]:
        raise ValueError("radio is not enabled")
def _radio_send_bytes(msg):
    _radio_ready()
    b = bytes(msg)[:_radio["cfg"]["length"]]
    _silinx.radio_send("".join(["%02x" % c for c in b]))
def _radio_take():
    _radio_ready()
    p = _silinx.radio_take()
    if p is None:
        return None
    h, rssi, us = p.split(",")
    return (bytes.fromhex(h), int(rssi), int(us))
def _radio_receive_bytes():
    p = _radio_take()
    return None if p is None else p[0]
def _radio_receive():
    b = _radio_receive_bytes()
    if b is None:
        return None
    if len(b) >= 3 and b[0] == 1 and b[1] == 0 and b[2] == 1:
        return str(b[3:], "utf-8")
    raise ValueError("received packet is not a string")
def _radio_receive_bytes_into(buf):
    b = _radio_receive_bytes()
    if b is None:
        return None
    n = min(len(b), len(buf))
    for i in range(n):
        buf[i] = b[i]
    return n
_module("radio", RATE_1MBIT=0, RATE_2MBIT=1, config=_radio_config, on=_radio_on, off=_radio_off, reset=_radio_reset,
    send_bytes=_radio_send_bytes, send=lambda s: _radio_send_bytes(b"\\x01\\x00\\x01" + str(s).encode()),
    receive_bytes=_radio_receive_bytes, receive=_radio_receive, receive_full=_radio_take, receive_bytes_into=_radio_receive_bytes_into)
`;

/** The Python run after `microbit`'s: its uart, i2c, spi, music, speaker, microphone, radio and audio. */
export const microbitIo = () => IO;
