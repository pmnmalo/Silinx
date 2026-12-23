# main.py: the clock example (the FPGA's: a digital clock set with the buttons) on an NodeMCU DevKit v1.0 with its shield,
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

# the shield (bench/bench.circ.json): two 74HC595s in a chain, SER on GPIO13, SRCLK on GPIO14, RCLK on GPIO12: U2's
# QA..QH LD0..LD7, U1's QA..QF the LCD 16x2's RS, E and D4..D7 (its RW on GND); a 74HC165, its SH/LD on GPIO16, its CLK
# on GPIO14 too, its QH on GPIO5: its H..E BTN0..BTN3 (1 while pressed: pull-downs on the shield), its D..A SW0..SW3
# (1 when on)
SER, SRCLK, RCLK = Pin(13, Pin.OUT), Pin(14, Pin.OUT), Pin(12, Pin.OUT)
LOAD, KEYS = Pin(16, Pin.OUT, value=1), Pin(5, Pin.IN)


class Key:
    # the 74HC165's input n, the first out of it n = 0
    def __init__(self, n):
        self.n = n

    def value(self):
        LOAD.value(0)
        LOAD.value(1)
        for _ in range(self.n):
            SRCLK.value(1)
            SRCLK.value(0)
        # (its output's time to settle)
        time.sleep_us(5)
        return KEYS.value()


BTNS = [Key(n) for n in range(4)]
SWS = [Key(n) for n in range(4, 8)]
# the two 74HC595s' bytes: U2's (the LEDs), U1's (the LCD's RS on QA, E on QB, D4..D7 on QC..QF)
OUT = [0, 0]


def shift():
    # the bytes into the chain, U2's first, each its QH first, then latched
    for v in OUT:
        for i in range(7, -1, -1):
            SER.value((v >> i) & 1)
            SRCLK.value(1)
            SRCLK.value(0)
    RCLK.value(1)
    RCLK.value(0)


def leds(v):
    if v != OUT[0]:
        OUT[0] = v
        shift()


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
    # an HD44780 in 4-bit mode on U1, written only; row() rewrites a row when its text changes
    def __init__(self):
        shift()
        for v in (3, 3, 3, 2):
            self.nibble(v, 0)
            time.sleep_ms(5)
        for c in (0x28, 0x0C, 0x06, 0x01):
            self.cmd(c)
        time.sleep_ms(2)
        self.shown = ['', '']

    def nibble(self, v, rs):
        # its RS and the nibble with E high, then E low: written on E's falling edge
        OUT[1] = rs | 2 | (v << 2)
        shift()
        OUT[1] = rs | (v << 2)
        shift()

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
