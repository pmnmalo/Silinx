# main.py: the stopwatch example (the FPGA's: a stopwatch with lap memory) on an ESP32 DevKitC with its shield, in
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
