# main.py: the traffic example (the FPGA's: a pedestrian crossing) on an ESP32 DevKitC with its shield, in
# MicroPython. The cars have green until a pedestrian presses BTN0; then (after at least 5 s of green) yellow 2 s, all
# red 1 s, the pedestrians' green 5 s, their green blinking 3 s (the seconds left to cross on the LCD, 8 to 1), all red
# 1 s, and the cars' green again.
#   LD7 / LD6 / LD5 : the cars' red / yellow / green
#   LD1 / LD0       : the pedestrians' red / green
#   LCD             : the phase on its first row; the seconds left to cross on its second
#   BTN0            : "press to cross": remembered until the pedestrians get their green
#   SW0             : reset
#   SW1             : night mode: the cars' yellow flashes, the pedestrians' lamps are off
from machine import Pin
import time

# the shield (bench/bench.circ.json): LD0..LD7 on GPIO13, 12, 14, 27, 26, 25, 33, 32, BTN0..BTN3 on GPIO34, 35, 36, 39
# (inputs only; 1 while pressed), SW0..SW3 on GPIO4, 5, 18, 19 (1 when on), the LCD 16x2 on GPIO21 (RS), GPIO22 (E),
# GPIO23, 15, 2 and 0 (D4..D7), its RW on GND
LEDS = [Pin(n, Pin.OUT) for n in (13, 12, 14, 27, 26, 25, 33, 32)]
# (the switches pulled down, off with no shield; the buttons' pins have no pull: the shield's give their levels)
BTNS = [Pin(n, Pin.IN, 0) for n in (34, 35, 36, 39)]
SWS = [Pin(n, Pin.IN, Pin.PULL_DOWN) for n in (4, 5, 18, 19)]


def leds(v):
    for i, p in enumerate(LEDS):
        p.value((v >> i) & 1)


def sw(i):
    return SWS[i].value()


class Buttons:
    # each button's press, once: pressed() the buttons pressed since the last call
    def __init__(self):
        self.held = [0] * len(BTNS)

    def pressed(self):
        now = [b.value() for b in BTNS]
        new = [n and not h for n, h in zip(now, self.held)]
        self.held = now
        return new


class LCD:
    # an HD44780 in 4-bit mode, written only; row() rewrites a row when its text changes
    def __init__(self, rs=21, e=22, d=(23, 15, 2, 0)):
        self.rs, self.e, self.d = Pin(rs, Pin.OUT), Pin(e, Pin.OUT), [Pin(n, Pin.OUT) for n in d]
        self.e.value(0)
        for v in (3, 3, 3, 2):
            self.nibble(v, 0)
            time.sleep_ms(5)
        for c in (0x28, 0x0C, 0x06, 0x01):
            self.cmd(c)
        time.sleep_ms(2)
        self.shown = ['', '']

    def nibble(self, v, rs):
        self.rs.value(rs)
        for i, p in enumerate(self.d):
            p.value((v >> i) & 1)
        self.e.value(1)
        self.e.value(0)

    def cmd(self, c, rs=0):
        self.nibble(c >> 4, rs)
        self.nibble(c & 15, rs)
        time.sleep_us(50)

    def row(self, r, s):
        s = (s + ' ' * 16)[:16]
        if s == self.shown[r]:
            return
        self.shown[r] = s
        self.cmd(0x80 | (0x40 * r))
        for ch in s:
            self.cmd(ord(ch), 1)

# the phases, as the FPGA's state diagram's: their names, their lengths (s; CARS at least), their lamps
NAMES = ('Cars: green', 'Cars: yellow', 'All red', 'Walk', 'Walk: hurry', 'All red', 'Night')
LENGTH = (5, 2, 1, 5, 3, 1, 0)
LAMPS = (0x22, 0x42, 0x82, 0x81, 0x81, 0x82, 0x40)
CARS, WALK, WALK_END, NIGHT = 0, 3, 4, 6

lcd = LCD()
buttons = Buttons()
phase, start, request = CARS, time.ticks_ms(), False


def enter(p):
    global phase, start
    phase, start = p, time.ticks_ms()


while True:
    if buttons.pressed()[0]:
        request = True
    if sw(0):
        enter(CARS)
        request = False
    elif sw(1) != (phase == NIGHT):
        enter(NIGHT if sw(1) else CARS)
    t = time.ticks_diff(time.ticks_ms(), start)
    if phase != NIGHT and t >= LENGTH[phase] * 1000 and (phase != CARS or request):
        enter((phase + 1) % 6)
        if phase == WALK:
            request = False
        t = 0
    # (2 Hz: on in each second's first and third quarter)
    blink = (t // 250) % 2 == 0
    lamps = LAMPS[phase]
    if phase == WALK_END and not blink:
        lamps &= ~0x01
    if phase == NIGHT and not blink:
        lamps = 0
    leds(lamps)
    left = (8 if phase == WALK else 3 if phase == WALK_END else 0) - t // 1000
    lcd.row(0, NAMES[phase])
    lcd.row(1, 'Cross: %d s' % left if phase in (WALK, WALK_END) else '')
    time.sleep_ms(10)
