# main.py: the blinky example (the FPGA's: a knight rider and its steps counted in decimal) on an ESP32 DevKitC with
# its shield, in MicroPython.
#   LD0..LD7  : a knight rider (one LED going to and fro), or (SW1) the steps in binary; SW3 inverts them
#   LCD       : the mode on its first row; the steps counted in decimal, 0000 to 9999, and the speed on its second
#   BTN1/BTN0 : faster / slower (8 speeds, 80 / 2^speed steps a second, from 80 to 0.6; 5, 2.5 a second, at the start)
#   SW0       : reset (the steps 0000, the knight at LD0)
#   SW2       : pause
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

lcd = LCD()
buttons = Buttons()
pos, way, steps, speed = 0, 1, 0, 5
last = time.ticks_ms()
while True:
    b = buttons.pressed()
    if b[1] and speed > 0:
        speed -= 1
    if b[0] and speed < 7:
        speed += 1
    if sw(0):
        pos, way, steps = 0, 1, 0
    elif not sw(2) and time.ticks_diff(time.ticks_ms(), last) >= (1000 << speed) // 80:
        last = time.ticks_ms()
        steps = (steps + 1) % 10000
        if pos + way < 0 or pos + way > 7:
            way = -way
        pos += way
    shown = steps & 0xFF if sw(1) else 1 << pos
    leds(shown ^ 0xFF if sw(3) else shown)
    lcd.row(0, 'Binary counter' if sw(1) else 'Knight rider')
    lcd.row(1, 'Steps %04d  sp %d' % (steps, speed))
    time.sleep_ms(10)
