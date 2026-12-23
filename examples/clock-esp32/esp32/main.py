# main.py: the clock example (the FPGA's: a digital clock set with the buttons) on an ESP32 DevKitC with its shield,
# in MicroPython.
#   LCD     : hours and minutes, HH:MM (the colon blinks every second), on its first row; what it shows on its second
#   BTN3    : hours + 1
#   BTN2    : minutes + 1
#   BTN1    : seconds to 0 (press it when the minute changes on another clock: synchronised)
#   BTN0    : minutes and seconds (MM:SS) instead of hours and minutes, and back
#   SW0     : reset (00:00)
#   SW1     : 12-hour display (1:00 to 12:59; LD6 lit after noon); 24-hour when off
#   LD5-LD0 : the seconds, in binary; LD7 blinks with the seconds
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
h, m, s, mmss = 0, 0, 0, False
tick = time.ticks_ms()
while True:
    b = buttons.pressed()
    if sw(0):
        h, m, s = 0, 0, 0
        tick = time.ticks_ms()
    if b[3]:
        h = (h + 1) % 24
    if b[2]:
        m = (m + 1) % 60
    if b[1]:
        s, tick = 0, time.ticks_ms()
    if b[0]:
        mmss = not mmss
    while time.ticks_diff(time.ticks_ms(), tick) >= 1000:
        tick = time.ticks_add(tick, 1000)
        s += 1
        if s == 60:
            s, m = 0, m + 1
            if m == 60:
                m, h = 0, (h + 1) % 24
    first = time.ticks_diff(time.ticks_ms(), tick) < 500
    hh = (h % 12 or 12) if sw(1) else h
    leds(s | (0x40 if sw(1) and h >= 12 else 0) | (0x80 if first else 0))
    a, c = (m, s) if mmss else (hh, m)
    lcd.row(0, '     %02d%s%02d' % (a, ':' if first else ' ', c))
    lcd.row(1, 'Minutes:seconds' if mmss else ('12-hour' + (' PM' if h >= 12 else ' AM')) if sw(1) else '24-hour')
    time.sleep_ms(10)
