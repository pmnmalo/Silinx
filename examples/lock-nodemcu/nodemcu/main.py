# main.py: the lock example (the FPGA's: a combination lock) on an NodeMCU DevKit v1.0 with its shield, in MicroPython.
# The code is 2 0 2 6: set a digit on the switches, press Enter, the next digit, Enter... The four digits right open the
# lock; a wrong one locks it for a penalty (3 s, then 6 s: the seconds left on the LCD), and the third wrong one sounds
# the alarm until reset.
#   SW3..SW0        : the digit, in binary
#   BTN0            : Enter: the digit typed
#   BTN1            : Clear: the code started again (and the lock closed)
#   BTN2            : reset
#   LD0 / LD1 / LD2 : open / alarm / locked out
#   LD7..LD4        : the digit
#   LCD             : the digits typed on its first row; the digit, Open, the seconds of a lock-out or ALARM on its second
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

CODE = (2, 0, 2, 6)
lcd = LCD()
buttons = Buttons()
typed, right, fails, state, until = [], 0, 0, 'code', 0   # state: code, open, locked, alarm


def again():
    global typed, right, state
    typed, right, state = [], 0, 'code'


while True:
    b = buttons.pressed()
    digit = sw(0) | sw(1) << 1 | sw(2) << 2 | sw(3) << 3
    if b[2]:
        again()
        fails = 0
    elif state == 'locked' and time.ticks_diff(until, time.ticks_ms()) <= 0:
        again()
    elif state in ('code', 'open') and b[1]:
        again()
    elif state == 'code' and b[0]:
        typed.append(digit)
        if digit == CODE[right]:
            right += 1
            if right == 4:
                state, fails = 'open', 0
        else:
            fails += 1
            if fails == 3:
                state = 'alarm'
            else:
                state, until = 'locked', time.ticks_add(time.ticks_ms(), 3000 * fails)
    leds(digit << 4 | (state == 'open') | (state == 'alarm') << 1 | (state in ('locked', 'alarm')) << 2)
    lcd.row(0, 'Code ' + ' '.join([str(d) for d in typed] + ['_'] * (4 - len(typed))))
    if state == 'open':
        lcd.row(1, 'Open')
    elif state == 'locked':
        lcd.row(1, 'Wait %d s' % ((time.ticks_diff(until, time.ticks_ms()) + 999) // 1000))
    elif state == 'alarm':
        lcd.row(1, 'ALARM')
    else:
        lcd.row(1, 'Digit %d' % digit)
    time.sleep_ms(10)
