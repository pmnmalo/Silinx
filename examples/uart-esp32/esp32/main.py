# main.py: the uart example (the FPGA's: serial communication with a terminal) on an ESP32 DevKitC with its shield,
# in MicroPython, on its USB serial port (its console): each line received is sent back (an echo), and shown. The
# ESP32's MicroPython reads its console a line at a time, with input(); a Timer watches BTN0 meanwhile.
#   console  : what you type comes back, once you press Enter
#   LCD      : the characters received, counted in hexadecimal (00 to FF and again), and the last one
#   LD7..LD0 : the last character received, in binary
#   BTN0     : sends the message "Hello from Silinx!" and a line's end (CR LF)
from machine import Pin, Timer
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


def watch(t):
    # (every 10 ms, while input() waits for a line)
    if buttons.pressed()[0]:
        print('Hello from Silinx!')   # (MicroPython's console: CR LF)


Timer(0).init(mode=Timer.PERIODIC, period=10, callback=watch)
count, last = 0, None
while True:
    leds(ord(last) if last else 0)
    lcd.row(0, 'Received %02X' % count)
    lcd.row(1, 'Last %s' % (repr(last) if last else '-'))
    line = input()   # (its console's echo: the line typed comes back)
    if line:
        count, last = (count + len(line)) % 256, line[-1]
