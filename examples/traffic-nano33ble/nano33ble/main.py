# main.py: the traffic example (the FPGA's: a pedestrian crossing) on an Arduino Nano 33 BLE Rev2 with its shield, in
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
