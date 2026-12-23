# main.py: the blinky example (the FPGA's: a knight rider and its steps counted in decimal) on an Arduino Nano 33 BLE Rev2 with
# its shield, in MicroPython.
#   LD0..LD7  : a knight rider (one LED going to and fro), or (SW1) the steps in binary; SW3 inverts them
#   LCD       : the mode on its first row; the steps counted in decimal, 0000 to 9999, and the speed on its second
#   BTN1/BTN0 : faster / slower (8 speeds, 80 / 2^speed steps a second, from 80 to 0.6; 5, 2.5 a second, at the start)
#   SW0       : reset (the steps 0000, the knight at LD0)
#   SW2       : pause
from machine import Pin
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
