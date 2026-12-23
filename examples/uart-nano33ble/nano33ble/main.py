# main.py: the uart example (the FPGA's: serial communication with a terminal) on an Arduino Nano 33 BLE Rev2 with its shield,
# in MicroPython, on its USB serial port (its console): each line received is sent back (an echo), and shown. Its
# MicroPython reads its console a line at a time, with input(); a Timer watches BTN0 meanwhile.
#   console  : what you type comes back, once you press Enter
#   LCD      : the characters received, counted in hexadecimal (00 to FF and again), and the last one
#   LD7..LD0 : the last character received, in binary
#   BTN0     : sends the message "Hello from Silinx!" and a line's end (CR LF)
from machine import Pin, Timer
import time

# the shield (bench/bench.circ.json): two 74HC595s in a chain, SER on D2, SRCLK on D3, RCLK on D4: U2's
# QA..QH LD0..LD7, U1's QA..QF the LCD 16x2's RS, E and D4..D7 (its RW on GND); BTN0..BTN3 on D5, D6, D7, D8 (1 while
# pressed: pull-downs on the shield), SW0..SW3 on D9, D10, D11, D12 (1 when on)
SER, SRCLK, RCLK = Pin('D2', Pin.OUT), Pin('D3', Pin.OUT), Pin('D4', Pin.OUT)
# (inputs pulled down, off with no shield: its pull-downs and switches win)
BTNS = [Pin(n, Pin.IN, Pin.PULL_DOWN) for n in ('D5', 'D6', 'D7', 'D8')]
SWS = [Pin(n, Pin.IN, Pin.PULL_DOWN) for n in ('D9', 'D10', 'D11', 'D12')]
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


def watch(t):
    # (every 10 ms, while input() waits for a line)
    if buttons.pressed()[0]:
        print('Hello from Silinx!')   # (MicroPython's console: CR LF)


Timer(1, period=10000, mode=Timer.PERIODIC, callback=watch).start()
count, last = 0, None
while True:
    leds(ord(last) if last else 0)
    lcd.row(0, 'Received %02X' % count)
    lcd.row(1, 'Last %s' % (repr(last) if last else '-'))
    line = input()   # (its console's echo: the line typed comes back)
    if line:
        count, last = (count + len(line)) % 256, line[-1]
