# main.py: the lock example (the FPGA's: a combination lock) on a BBC micro:bit v2 with its shield, in MicroPython.
# The code is 2 0 2 6: set a digit on the switches, press A (Enter), the next digit, A… The four digits right open the
# lock; a wrong one locks it for a penalty (3 s, then 6 s: the seconds left on the display), and the third wrong one
# sounds the alarm until reset.
#   SW3..SW0        : the digit, in binary
#   A               : Enter: the digit typed
#   B               : Clear: the code started again (and the lock closed)
#   logo            : reset
#   LD0 / LD1 / LD2 : open / alarm / locked out
#   LD7..LD4        : the digit
#   display         : the digit (a hexadecimal one past 9), a tick when open, the seconds of a lock-out, a skull: ALARM
#   console         : the digits typed, and what they did (Open, Wait 3 s, ALARM)
from microbit import *

# the shield (bench/bench.circ.json): LD0..LD7 on P0, P1, P2, P8, P9, P12, P13, P14, SW0..SW3 on P15, P16, P19, P20
# (1 when on); buttons A and B and the logo the micro:bit's own
LEDS = [pin0, pin1, pin2, pin8, pin9, pin12, pin13, pin14]
SWS = [pin15, pin16, pin19, pin20]
shown = [None, None]


def leds(v):
    # (each LED written only when the byte changes)
    if v != shown[0]:
        shown[0] = v
        for i, p in enumerate(LEDS):
            p.write_digital((v >> i) & 1)


def show(x):
    # (the display written only when what it shows changes: a character or an image)
    if x != shown[1]:
        shown[1] = x
        display.show(x)


def sw(i):
    return SWS[i].read_digital()


CODE = (2, 0, 2, 6)
typed, right, fails, state, until = [], 0, 0, 'code', 0   # state: code, open, locked, alarm
touched = False


def again():
    global typed, right, state
    typed, right, state = [], 0, 'code'


while True:
    logo = pin_logo.is_touched() and not touched
    touched = pin_logo.is_touched()
    digit = sw(0) | sw(1) << 1 | sw(2) << 2 | sw(3) << 3
    if logo:
        again()
        fails = 0
        print('Reset')
    elif state == 'locked' and until - running_time() <= 0:
        again()
    elif state in ('code', 'open') and button_b.was_pressed():
        again()
        print('Clear')
    elif state == 'code' and button_a.was_pressed():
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
                state, until = 'locked', running_time() + 3000 * fails
        print('Code', ' '.join([str(d) for d in typed]), {'open': 'Open', 'alarm': 'ALARM', 'locked': 'Wait %d s' % (3 * fails), 'code': ''}[state])
    leds(digit << 4 | (state == 'open') | (state == 'alarm') << 1 | (state in ('locked', 'alarm')) << 2)
    if state == 'open':
        show(Image.YES)
    elif state == 'locked':
        show(str((until - running_time() + 999) // 1000))
    elif state == 'alarm':
        show(Image.SKULL)
    else:
        show('%X' % digit)
    sleep(10)
