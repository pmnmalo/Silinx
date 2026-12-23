# main.py: the lock example (the FPGA's: a combination lock) on an ESP32 DevKitC with its shield, in MicroPython.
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
