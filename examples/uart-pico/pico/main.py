# main.py: the uart example (the FPGA's: serial communication with a terminal) on a Raspberry Pi Pico with its shield,
# in MicroPython, on its USB serial port (its console): each character received is sent back (an echo), and shown.
#   console  : what you type comes back
#   LCD      : the characters received, counted in hexadecimal (00 to FF and again), and the last one
#   LD7..LD0 : the last character received, in binary
#   BTN0     : sends the message "Hello from Silinx!" and a line's end (CR LF)
from machine import Pin
import time

# the shield (bench/bench.circ.json): LD0..LD7 on GP6..GP13, BTN0..BTN3 on GP14..GP17 (1 while pressed), SW0..SW3 on
# GP18..GP21 (1 when on), the LCD 16x2 on GP22 (RS), GP26 (E), GP27, GP28, GP2 and GP3 (D4..D7), its RW on GND
LEDS = [Pin(n, Pin.OUT) for n in range(6, 14)]
# (inputs pulled down, off with no shield: its pull-downs and switches win)
BTNS = [Pin(n, Pin.IN, Pin.PULL_DOWN) for n in range(14, 18)]
SWS = [Pin(n, Pin.IN, Pin.PULL_DOWN) for n in range(18, 22)]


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
    def __init__(self, rs=22, e=26, d=(27, 28, 2, 3)):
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
import sys
import select

lcd = LCD()
buttons = Buttons()
poll = select.poll()
poll.register(sys.stdin, select.POLLIN)
count, last = 0, None
while True:
    if buttons.pressed()[0]:
        sys.stdout.write('Hello from Silinx!\n')   # (MicroPython's console: CR LF)
    while poll.poll(0):
        c = sys.stdin.read(1)
        sys.stdout.write(c)
        count, last = (count + 1) % 256, c
    leds(ord(last) if last else 0)
    lcd.row(0, 'Received %02X' % count)
    lcd.row(1, 'Last %s' % (repr(last) if last else '-'))
    time.sleep_ms(10)
