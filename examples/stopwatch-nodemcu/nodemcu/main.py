# main.py: the stopwatch example (the FPGA's: a stopwatch with lap memory) on an NodeMCU DevKit v1.0 with its shield, in
# MicroPython.
#   LCD  : the time, seconds and hundredths, 00.00 to 99.99 (then 00.00 again), on its first row (a lap's while the laps
#          are recalled); the laps stored, and running or stopped, on its second
#   BTN0 : start / stop (while recalling the laps: back to the running time)
#   BTN1 : lap: the time stored (up to 99 laps); LD0..LD7 count the laps
#   BTN2 : clear (when stopped): the time and the laps
#   BTN3 : recall: the stored laps one after the other (LD0..LD7: the lap's number), then back
#   SW0  : reset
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
running, base, laps, recall = False, 0, [], 0   # base: the hundredths counted before the last start
started = time.ticks_ms()


def now():
    return (base + (time.ticks_diff(time.ticks_ms(), started) // 10 if running else 0)) % 10000


while True:
    b = buttons.pressed()
    if sw(0):
        running, base, laps, recall = False, 0, [], 0
    if b[0]:
        if recall:
            recall = 0
        elif running:
            base, running = now(), False
        else:
            started, running = time.ticks_ms(), True
    if b[1] and running and len(laps) < 99:
        laps.append(now())
    if b[2] and not running:
        base, laps, recall = 0, [], 0
    if b[3] and laps:
        recall = (recall + 1) % (len(laps) + 1)
    t = laps[recall - 1] if recall else now()
    leds(recall or len(laps))
    lcd.row(0, ('Lap %02d  ' % recall if recall else 'Time    ') + '%02d.%02d' % (t // 100, t % 100))
    lcd.row(1, 'Laps %02d  %s' % (len(laps), 'running' if running else 'stopped'))
    time.sleep_ms(10)
