// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A BBC micro:bit v2 node's MicroPython modules (#6646, docs/SPECIFICATION.md, The micro:bit): `microbit` of Silinx's own,
// behavioural, as the micro:bit port's (pin0…pin20, button_a and button_b, display, Image, accelerometer and its
// gestures, compass, pin_logo, sleep, running_time, temperature; their values the node's sensors, core/microbit-sense.js), on the ESP32's engine and its bridge `_silinx` (core/esp32-engine.js, its pins named P0…P20), after the
// ESP32's prelude (core/esp32-python.js: its `time`, its Timers, which run a display's animation while the program goes
// on). The same program runs on a real micro:bit with its own MicroPython. The board's parts are on its edge connector's
// pins as on the board: button A on P5 and B on P11 (pressed: 0, the board's pull-ups), the display's columns on P3, P4,
// P6, P7 and P10 (a pin of them the display's while it is on). The display's 25 LEDs are the node's (core/bench-sim-
// nrf52.js): their brightness, 0 to 9, handed over as one string of 25 digits, row after row.
//
// Isomorphic ES module, no DOM; its imports the sensors' gestures (core/microbit-sense.js) and its input and output's
// Python (core/microbit-python-io.js), neither with imports.
import { GESTURES } from './microbit-sense.js';
import { microbitIo } from './microbit-python-io.js';

/** The micro:bit's 5×5 font, ASCII 32 to 126 (the micro:bit DAL's, MicroBitFont.cpp's pendolino3, MIT): five rows a
 *  character, each row's bits 4 (the leftmost column) to 0 (the rightmost). */
const FONT_HEX = [
  '000000000008080800080a4a4000000a5fea5fea0ed92ed36e19324489330c924c924d080800000004880808040804848488000a448a40',
  '00048ec480000000048800000ec000000000080001224488100c9252524c048c84848e1c824c901e1ec244924c06ca525fe21ff01ec13e',
  '02448ed12e1fe24488100ed12ed12e0ed12ec488000800080000048004880244880482000ec00ec008048244880ed126c0040ed135b36c',
  '0c925ed2521c925c925c0ed010100e1c9252525c1ed01c901e1ed01c90100ed013712e12525ed2521c8808081c1fe242524c1254981492',
  '101010101e113b75b131113935b3710c9252524c1c925c90100c92524c861c925c92510ed00c825c1fe4848484125252524c1131312a44',
  '113135bb7112524c9252112a4484841ec488101e0ec808080e10080482410ec242424e048a400000000000001f0804800000000ed2524f',
  '10101c925c000ed0100e02424ed24e0c925c900e06c81c88080ed24ec24c10101c92520800080808024002424c10149814920808080806',
  '001b75b131001c925252000c92524c001c925c90000ed24ec2000ed010100006c8049808080ec807001252524f0011312a4400113135bb',
  '00124c8c9200112a4498001ec4881e06c48c8486080808080818080c881800000c8360'].join('');

// the font's bytes as written in the DAL (475, read 5 a character, each masked to its 5 columns)
const FONT_BYTES = (() => { const b = []; for (let i = 0; i < FONT_HEX.length; i += 2) b.push(parseInt(FONT_HEX.slice(i, i + 2), 16) & 0x1f); return b; })();

/** A character's 5×5 glyph: its rows' bits (4 the leftmost column), '?' for one the font has not. */
export function glyph(ch) {
  const c = ch.codePointAt(0), i = c >= 32 && c <= 126 ? c - 32 : 31;
  return FONT_BYTES.slice(i * 5, i * 5 + 5);
}

/** The micro:bit's built-in images (its MicroPython's microbitconstimage, 9 a lit LED), by name. */
export const IMAGES = {
  HEART: '09090:99999:99999:09990:00900', HEART_SMALL: '00000:09090:09990:00900:00000',
  HAPPY: '00000:09090:00000:90009:09990', SMILE: '00000:00000:00000:90009:09990', SAD: '00000:09090:00000:09990:90009',
  CONFUSED: '00000:09090:00000:09090:90909', ANGRY: '90009:09090:00000:99999:90909', ASLEEP: '00000:99099:00000:09990:00000',
  SURPRISED: '09090:00000:00900:09090:00900', SILLY: '90009:00000:99999:00909:00999', FABULOUS: '99999:99099:00000:09090:09990',
  MEH: '09090:00000:00090:00900:09000', YES: '00000:00009:00090:90900:09000', NO: '90009:09090:00900:09090:90009',
  CLOCK12: '00900:00900:00900:00000:00000', CLOCK1: '00090:00090:00900:00000:00000', CLOCK2: '00000:00099:00900:00000:00000',
  CLOCK3: '00000:00000:00999:00000:00000', CLOCK4: '00000:00000:00900:00099:00000', CLOCK5: '00000:00000:00900:00090:00090',
  CLOCK6: '00000:00000:00900:00900:00900', CLOCK7: '00000:00000:00900:09000:09000', CLOCK8: '00000:00000:00900:99000:00000',
  CLOCK9: '00000:00000:99900:00000:00000', CLOCK10: '00000:99000:00900:00000:00000', CLOCK11: '09000:09000:00900:00000:00000',
  ARROW_N: '00900:09990:90909:00900:00900', ARROW_NE: '00999:00099:00909:09000:90000', ARROW_E: '00900:00090:99999:00090:00900',
  ARROW_SE: '90000:09000:00909:00099:00999', ARROW_S: '00900:00900:90909:09990:00900', ARROW_SW: '00009:00090:90900:99000:99900',
  ARROW_W: '00900:09000:99999:09000:00900', ARROW_NW: '99900:99000:90900:00090:00009',
  TRIANGLE: '00000:00900:09090:99999:00000', TRIANGLE_LEFT: '90000:99000:90900:90090:99999',
  CHESSBOARD: '09090:90909:09090:90909:09090', DIAMOND: '00900:09090:90009:09090:00900',
  DIAMOND_SMALL: '00000:00900:09090:00900:00000', SQUARE: '99999:90009:90009:90009:99999',
  SQUARE_SMALL: '00000:09990:09090:09990:00000', RABBIT: '90900:90900:99990:99090:99990', COW: '90009:90009:99999:09990:00900',
  MUSIC_CROTCHET: '00900:00900:00900:99900:99900', MUSIC_QUAVER: '00900:00990:00909:99900:99900',
  MUSIC_QUAVERS: '09999:09009:09009:99099:99099', PITCHFORK: '90909:90909:99999:00900:00900',
  XMAS: '00900:09990:00900:09990:99999', PACMAN: '09999:99090:99900:99990:09999', TARGET: '00900:09990:99099:09990:00900',
  TSHIRT: '99099:99999:09990:09990:09990', ROLLERSKATE: '00099:00099:99999:99999:09090', DUCK: '09900:99900:09999:09990:00000',
  HOUSE: '00900:09990:99999:09990:09090', TORTOISE: '00000:09990:99999:09090:00000', BUTTERFLY: '99099:99999:00900:99999:99099',
  STICKFIGURE: '00900:99999:00900:09090:90009', GHOST: '99999:90909:99999:99999:90909', SWORD: '00900:00900:00900:09990:00900',
  GIRAFFE: '99000:09000:09000:09990:09090', SKULL: '09990:90909:99999:09990:09990', UMBRELLA: '09990:99999:00900:90900:09900',
  SNAKE: '99000:99099:09090:09990:00000', SCISSORS: '99009:99090:00900:99090:99009',
};

/** The edge connector's pins a program has (pin0…pin16, pin19, pin20: 17 and 18 are its 3V); those that read an analog
 *  level (read_analog), those touched (is_touched), the display's columns (COL1…COL5: P4, P7, P3, P6, P10). */
export const MICROBIT_PINS = [...Array(17).keys(), 19, 20];
const ANALOG_PINS = [0, 1, 2, 3, 4, 10];
const TOUCH_PINS = [0, 1, 2];
const DISPLAY_PINS = [3, 4, 6, 7, 10];
/** The pins the board itself pulls up, with nothing wired read 1 whatever the program's pull: buttons A's and B's (10 kΩ)
 *  and the external I²C bus's, P19 and P20 (4.7 kΩ, #9845), each stronger than the chip's own pulls (about 12 kΩ). */
export const BOARD_PULL_UPS = [5, 11, 19, 20];

/** What a program that uses a display's pin while the display is on is told (a ValueError). */
export const displayPinText = n => `pin${n} is the display's: display.off() frees it`;

const MODULES = `_WHO = "micro:bit"
# (its firmware has no asyncio nor abc: MicroPython's WebAssembly port's own, frozen in it, not found here, #9743)
sys.path[:] = [p for p in sys.path if p != ".frozen"]
_font = bytes.fromhex("${FONT_BYTES.map(b => b.toString(16).padStart(2, '0')).join('')}")
_DISPLAY_PINS = ${JSON.stringify(DISPLAY_PINS)}
_BOARD_PULL_UPS = ${JSON.stringify(BOARD_PULL_UPS)}
class Image:
    def __init__(self, *a):
        self._ro = False
        if len(a) == 0:
            w, h, px = 5, 5, None
        elif len(a) == 1 and isinstance(a[0], str):
            rows = [r for r in a[0].replace("\\n", ":").split(":")]
            if rows and rows[-1] == "":
                rows.pop()
            w, h = max([len(r) for r in rows] + [0]), len(rows)
            px = bytearray(w * h)
            for y in range(h):
                for x in range(len(rows[y])):
                    c = rows[y][x]
                    px[y * w + x] = 0 if c == " " else int(c)
        elif len(a) == 2:
            w, h, px = a[0], a[1], None
        elif len(a) == 3:
            w, h, px = a[0], a[1], bytearray(a[2])
            if len(px) != w * h:
                raise ValueError("image data is incorrect size")
        else:
            raise TypeError("Image(s) takes a string")
        if w < 0 or h < 0:
            raise ValueError("image cannot have negative dimensions")
        self._w, self._h = w, h
        self._px = px if px is not None else bytearray(w * h)
    def width(self):
        return self._w
    def height(self):
        return self._h
    def _at(self, x, y):
        if not (0 <= x < self._w and 0 <= y < self._h):
            raise ValueError("index out of bounds")
        return y * self._w + x
    def get_pixel(self, x, y):
        return self._px[self._at(x, y)]
    def set_pixel(self, x, y, v):
        if self._ro:
            raise TypeError("image cannot be modified (try copying first)")
        i = self._at(x, y)
        if not 0 <= v <= 9:
            raise ValueError("brightness out of bounds")
        self._px[i] = v
    def fill(self, v):
        if self._ro:
            raise TypeError("image cannot be modified (try copying first)")
        if not 0 <= v <= 9:
            raise ValueError("brightness out of bounds")
        for i in range(len(self._px)):
            self._px[i] = v
    def copy(self):
        return Image(self._w, self._h, self._px)
    def _shifted(self, dx, dy):
        out = Image(self._w, self._h)
        for y in range(self._h):
            for x in range(self._w):
                sx, sy = x + dx, y + dy
                if 0 <= sx < self._w and 0 <= sy < self._h:
                    out._px[y * self._w + x] = self._px[sy * self._w + sx]
        return out
    def shift_left(self, n):
        return self._shifted(n, 0)
    def shift_right(self, n):
        return self._shifted(-n, 0)
    def shift_up(self, n):
        return self._shifted(0, n)
    def shift_down(self, n):
        return self._shifted(0, -n)
    def crop(self, x, y, w, h):
        out = Image(w, h)
        for j in range(h):
            for i in range(w):
                if 0 <= x + i < self._w and 0 <= y + j < self._h:
                    out._px[j * w + i] = self._px[(y + j) * self._w + x + i]
        return out
    def invert(self):
        return Image(self._w, self._h, bytes([9 - v for v in self._px]))
    def blit(self, src, x, y, w, h, xdest=0, ydest=0):
        if self._ro:
            raise TypeError("image cannot be modified (try copying first)")
        for j in range(h):
            for i in range(w):
                if 0 <= xdest + i < self._w and 0 <= ydest + j < self._h:
                    v = src._px[(y + j) * src._w + x + i] if 0 <= x + i < src._w and 0 <= y + j < src._h else 0
                    self._px[(ydest + j) * self._w + xdest + i] = v
    def __add__(self, o):
        if self._w != o._w or self._h != o._h:
            raise ValueError("images must be the same size")
        return Image(self._w, self._h, bytes([min(9, a + b) for a, b in zip(self._px, o._px)]))
    def __mul__(self, f):
        if f < 0:
            raise ValueError("brightness multiplier must not be negative")
        return Image(self._w, self._h, bytes([min(9, int(v * f + 0.5)) for v in self._px]))
    def __eq__(self, o):
        return isinstance(o, Image) and self._w == o._w and self._h == o._h and bytes(self._px) == bytes(o._px)
    def _rows(self):
        return ["".join([str(self._px[y * self._w + x]) for x in range(self._w)]) + ":" for y in range(self._h)]
    def __repr__(self):
        return "Image('" + "".join(self._rows()) + "')"
    def __str__(self):
        return "Image(\\n" + "".join(["    '" + r + "'\\n" for r in self._rows()]) + ")"
def _const(s):
    i = Image(s)
    i._ro = True
    return i
${Object.entries(IMAGES).map(([k, v]) => `Image.${k} = _const("${v}")`).join('\n')}
Image.ALL_CLOCKS = [${['12', ...Array.from({ length: 11 }, (_, i) => `${i + 1}`)].map(n => `Image.CLOCK${n}`).join(', ')}]
Image.ALL_ARROWS = [${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].map(d => `Image.ARROW_${d}`).join(', ')}]
def _glyph(c):
    o = ord(c)
    i = o - 32 if 32 <= o <= 126 else 31
    img = Image(5, 5)
    for y in range(5):
        r = _font[i * 5 + y]
        for x in range(5):
            if r & (16 >> x):
                img._px[y * 5 + x] = 9
    return img
def _columns(text, monospace):
    # (the text's columns, each a list of 5 brightnesses: a character's glyph, its blank columns at its right left out
    # but monospace, then one blank column; a space 3 columns)
    cols = []
    for c in text:
        g = _glyph(c)
        w = 5
        if not monospace:
            w = 0
            for x in range(5):
                for y in range(5):
                    if g._px[y * 5 + x]:
                        w = x + 1
            if w == 0:
                w = 2
        for x in range(w):
            cols.append([g._px[y * 5 + x] for y in range(5)])
        cols.append([0] * 5)
    return cols
def _frame_of(cols, s):
    img = Image(5, 5)
    for x in range(5):
        if 0 <= s + x < len(cols):
            for y in range(5):
                img._px[y * 5 + x] = cols[s + x][y]
    return img
class _Display:
    def __init__(self):
        self._px = bytearray(25)
        self._on = True
        self._anim = None
        self._sent = None
    def _send(self):
        s = "".join([str(v) for v in self._px]) if self._on else "0" * 25
        if s != self._sent:
            self._sent = s
            _silinx.display(s)
    def _put(self, img):
        for y in range(5):
            for x in range(5):
                self._px[y * 5 + x] = img._px[y * img._w + x] if x < img._w and y < img._h else 0
        self._send()
    def _stop(self):
        if self._anim is not None:
            if self._anim in _timers:
                _timers.remove(self._anim)
            self._anim = None
    def _frames(self, frames, delay, wait, loop, clear):
        # (frames shown one after the other, each \`delay\` ms; wait=False: by a Timer's callback while the program goes on)
        self._stop()
        us = max(0, int(delay)) * 1000
        if wait:
            while True:
                for f in frames():
                    self._put(f)
                    _sleep_us(us)
                if not loop:
                    break
            if clear:
                self.clear()
            return
        it = [frames()]
        def step(entry):
            try:
                self._put(next(it[0]))
            except StopIteration:
                if loop:
                    it[0] = frames()
                    return step(entry)
                if entry in _timers:
                    _timers.remove(entry)
                self._anim = None
                if clear:
                    self.clear()
        self._anim = [_silinx.now_us() + us, us, step, None]
        self._anim[3] = self._anim
        try:
            self._put(next(it[0]))
        except StopIteration:
            self._anim = None
            return
        _timers.append(self._anim)
    def show(self, image, delay=400, *, wait=True, loop=False, clear=False):
        if isinstance(image, (int, float)):
            image = str(image)
        if isinstance(image, Image):
            self._stop()
            self._put(image)
            return
        if isinstance(image, str) and len(image) == 1:
            self._stop()
            self._put(_glyph(image))
            return
        items = list(image)
        def frames():
            for x in items:
                yield _glyph(x) if isinstance(x, str) else x
        self._frames(frames, delay, wait, loop, clear)
    def scroll(self, text, delay=150, *, wait=True, loop=False, monospace=False):
        cols = _columns(str(text), monospace)
        def frames():
            for s in range(-4, len(cols) + 1):
                yield _frame_of(cols, s)
        self._frames(frames, delay, wait, loop, False)
    def clear(self):
        self._stop()
        for i in range(25):
            self._px[i] = 0
        self._send()
    def set_pixel(self, x, y, v):
        if not (0 <= x < 5 and 0 <= y < 5):
            raise ValueError("index out of bounds")
        if not 0 <= v <= 9:
            raise ValueError("brightness out of bounds")
        self._px[y * 5 + x] = v
        self._send()
    def get_pixel(self, x, y):
        if not (0 <= x < 5 and 0 <= y < 5):
            raise ValueError("index out of bounds")
        return self._px[y * 5 + x]
    def on(self):
        self._on = True
        for n in _DISPLAY_PINS:
            if _pins[n]._mode != "unused":
                _silinx.pin_mode(n, 1, 0)
                _pins[n]._mode = "unused"
        self._send()
    def off(self):
        self._on = False
        self._send()
    def is_on(self):
        return self._on
    def read_light_level(self):
        return int(_silinx.sense("LIGHT"))
display = _Display()
class _MicroBitPin:
    NO_PULL = 0
    PULL_DOWN = 1
    PULL_UP = 2
    def __init__(self, n):
        self._n = n
        self._mode = "unused"
        self._pull = self.NO_PULL if n in (0, 1, 2, 5, 11) else self.PULL_DOWN
        self._period = 20000
    def _take(self, mode):
        if self._n in _DISPLAY_PINS and display._on:
            raise ValueError("pin%d is the display's: display.off() frees it" % self._n)
        self._mode = mode
    def _input(self, mode):
        self._take(mode)
        # (buttons A's and B's pins, P19 and P20: the board's pull-ups, whatever the program's)
        _silinx.pin_mode(self._n, 1, 2 if self._n in _BOARD_PULL_UPS or self._pull == 2 else 1 if self._pull == 1 else 0)
    def write_digital(self, v):
        if v not in (0, 1, True, False):
            raise ValueError("value must be 0 or 1")
        if self._mode != "write_digital":
            if self._mode == "write_analog":
                _silinx.pwm(self._n, 0, 0)
            self._take("write_digital")
            _silinx.pin_mode(self._n, 3, -1)
        _silinx.pin_set(self._n, 1 if v else 0)
    def read_digital(self):
        if self._mode != "read_digital":
            self._input("read_digital")
        return _silinx.pin_get(self._n)
    def write_analog(self, v):
        if not 0 <= v <= 1023:
            raise ValueError("value must be between 0 and 1023")
        self._take("write_analog")
        _silinx.pwm(self._n, 1000000 // self._period, int(v) * 65535 // 1023)
    def set_analog_period(self, ms):
        self.set_analog_period_microseconds(int(ms) * 1000)
    def set_analog_period_microseconds(self, us):
        if us < 256:
            raise ValueError("invalid period")
        self._period = int(us)
    def get_analog_period_microseconds(self):
        return self._period
    def set_pull(self, pull):
        self._pull = pull
        self._input("read_digital")
    def get_pull(self):
        return self._pull
    def get_mode(self):
        return self._mode
class _MicroBitAnalogDigitalPin(_MicroBitPin):
    def read_analog(self):
        if self._mode != "read_analog":
            self._input("read_analog")
        # (its voltage of 3.3 V, #9268: a circuit's, else its level's)
        v = _silinx.adcv(self._n)
        if v < -1e8:
            return 1023 if _silinx.adc(self._n) else 0
        return round(min(max(v / 3.3, 0.0), 1.0) * 1023)
class _MicroBitTouchPin(_MicroBitAnalogDigitalPin):
    def is_touched(self):
        # (resistive touch: the pin to GND through a finger; its level read with its pull-up)
        if self._mode != "touch":
            self._take("touch")
            _silinx.pin_mode(self._n, 1, 2)
        return _silinx.pin_get(self._n) == 0
    was_touched = _no("was_touched")
    get_touches = _no("get_touches")
    set_touch_mode = _no("set_touch_mode")
    touch_calibrate = _no("touch_calibrate")
_pins = {}
for _n in ${JSON.stringify(MICROBIT_PINS)}:
    _pins[_n] = (_MicroBitTouchPin if _n in ${JSON.stringify(TOUCH_PINS)} else _MicroBitAnalogDigitalPin if _n in ${JSON.stringify(ANALOG_PINS)} else _MicroBitPin)(_n)
for _n in (5, 11):
    _silinx.pin_mode(_n, 1, 2)
class _Button:
    def __init__(self, n):
        self._n = n
        self._was = 0
        self._got = 0
    def is_pressed(self):
        return _silinx.pin_get(self._n) == 0
    def was_pressed(self):
        c = _silinx.falls(self._n)
        r = c != self._was
        self._was = c
        return r
    def get_presses(self):
        c = _silinx.falls(self._n)
        r = c - self._got
        self._got = c
        return r
_GESTURES = ${JSON.stringify(GESTURES)}
def _gesture_name(name):
    if name not in _GESTURES:
        raise ValueError("invalid gesture")
    return name
class _Accelerometer:
    def __init__(self):
        self._range = 2
    def _axis(self, k):
        v = int(_silinx.sense(k))
        r = self._range * 1000
        return max(-r, min(r, v))
    def get_x(self):
        return self._axis("ACCEL_X")
    def get_y(self):
        return self._axis("ACCEL_Y")
    def get_z(self):
        return self._axis("ACCEL_Z")
    def get_values(self):
        return (self.get_x(), self.get_y(), self.get_z())
    def get_strength(self):
        x, y, z = self.get_values()
        return int((x * x + y * y + z * z) ** 0.5)
    def set_range(self, value):
        # (the nearest the accelerometer has: 2, 4 or 8 g)
        self._range = 2 if value <= 2 else 4 if value <= 4 else 8
    def current_gesture(self):
        return _silinx.gesture()
    def is_gesture(self, name):
        return _silinx.gesture() == _gesture_name(name)
    def was_gesture(self, name):
        return _silinx.was_gesture(_gesture_name(name))
    def get_gestures(self):
        g = _silinx.gestures()
        return tuple(g.split(",")) if g else ()
# (the compass, #7097: its field the node's sensors MAG_X, MAG_Y, MAG_Z in nT, its heading tilt-compensated by the node;
# calibrate() calibrates at once, with no game on the display, and heading() calibrates first as on the board)
class _Compass:
    def __init__(self):
        self._calibrated = False
    def get_x(self):
        return int(_silinx.sense("MAG_X"))
    def get_y(self):
        return int(_silinx.sense("MAG_Y"))
    def get_z(self):
        return int(_silinx.sense("MAG_Z"))
    def get_field_strength(self):
        x, y, z = self.get_x(), self.get_y(), self.get_z()
        return int((x * x + y * y + z * z) ** 0.5)
    def calibrate(self):
        self._calibrated = True
    def is_calibrated(self):
        return self._calibrated
    def clear_calibration(self):
        self._calibrated = False
    def heading(self):
        if not self._calibrated:
            self.calibrate()
        return int(_silinx.compass_heading())
class _TouchLogo:
    def is_touched(self):
        return _silinx.sense("LOGO") == 1
    was_touched = _no("was_touched")
    get_touches = _no("get_touches")
    set_touch_mode = _no("set_touch_mode")
    touch_calibrate = _no("touch_calibrate")
def _sleep(ms):
    _sleep_us(int(ms * 1000))
def _panic(n=0):
    display.scroll("PANIC " + str(n))
    raise SystemExit
def _scale(value, from_, to):
    # (an integer when both numbers of to are, the nearest, a half to the even one, as the board's: #9744)
    v = (value - from_[0]) / (from_[1] - from_[0]) * (to[1] - to[0]) + to[0]
    return v if isinstance(to[0], float) or isinstance(to[1], float) else round(v)
_mb = _module("microbit", Image=Image, display=display, button_a=_Button(5), button_b=_Button(11),
    sleep=_sleep, running_time=lambda: _silinx.ticks_us() // 1000, temperature=lambda: int(_silinx.sense("TEMP")),
    panic=_panic, reset=lambda: None, scale=_scale, accelerometer=_Accelerometer(), compass=_Compass(), pin_logo=_TouchLogo())
for _n in _pins:
    setattr(_mb, "pin%d" % _n, _pins[_n])
for _k in ("run_every", "ws2812_write"):
    setattr(_mb, _k, _no("microbit." + _k))
_m = _module("machine", freq=lambda *a: 64000000, unique_id=lambda: b"silinx", reset=lambda: None)
for _k in ("disable_irq", "enable_irq", "time_pulse_us"):
    setattr(_m, _k, _no("machine." + _k))
for _k in ("mem8", "mem16", "mem32"):
    setattr(_m, _k, _NoMem(_k))
`;

/** The Python run after the ESP32's modules for a micro:bit node: its `microbit` and `machine` (Silinx's), then its input and
 *  output's (core/microbit-python-io.js: uart, i2c, spi, music, the microphone, radio, #6646's phase 3). */
export const microbitModules = () => MODULES + microbitIo();
