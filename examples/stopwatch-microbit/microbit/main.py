# main.py: the stopwatch example (the FPGA's: a stopwatch with lap memory) on a BBC micro:bit v2 with its shield, in
# MicroPython. The time counts in hundredths, 00.00 to 99.99 (then 00.00 again).
#   display  : running, the seconds' last digit; stopped, the time scrolled once (12.34); a lap recalled, its number
#   console  : each start, stop, lap and recall, its time (Start 00.00, Stop 12.34, Lap 01 05.67, …)
#   A        : start / stop (while recalling the laps: back to the running time)
#   B        : lap: the time stored (up to 99 laps); LD0..LD7 count the laps
#   A and B  : clear (when stopped): the time and the laps
#   logo     : recall: the stored laps one after the other (LD0..LD7: the lap's number), then back
#   SW0      : reset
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
    # (a number, written only when it changes: a digit shown, two scrolled while the program goes on)
    if x != shown[1]:
        shown[1] = x
        if x > 9:
            display.scroll(str(x), delay=60, wait=False, loop=True)
        else:
            display.show(x)


def sw(i):
    return SWS[i].read_digital()


def text(t):
    return '%02d.%02d' % (t // 100, t % 100)


class Presses:
    # A, B, A and B together, the logo: each press once (A and B together not A's nor B's)
    def __init__(self):
        self.held = (False, False, False)
        self.both = False

    def take(self):
        a, b, logo = button_a.is_pressed(), button_b.is_pressed(), pin_logo.is_touched()
        if a and b:
            self.both = True
        out = {'logo': logo and not self.held[2]}
        # (a press counted on its release, so that A and B pressed together are one press of both)
        out['ab'] = self.both and not a and not b
        out['a'] = self.held[0] and not a and not b and not self.both
        out['b'] = self.held[1] and not b and not a and not self.both
        if not a and not b:
            self.both = False
        self.held = (a, b, logo)
        return out


presses = Presses()
running, base, laps, recall = False, 0, [], 0   # base: the hundredths counted before the last start
started = running_time()


def now():
    return (base + ((running_time() - started) // 10 if running else 0)) % 10000


while True:
    p = presses.take()
    if sw(0):
        running, base, laps, recall = False, 0, [], 0
    if p['a']:
        if recall:
            recall = 0
        elif running:
            base, running = now(), False
            print('Stop', text(base))
            display.scroll(text(base), delay=60, wait=False)
            shown[1] = 'scroll'
        else:
            started, running = running_time(), True
            print('Start', text(base))
    if p['b'] and running and len(laps) < 99:
        laps.append(now())
        print('Lap %02d %s' % (len(laps), text(laps[-1])))
    if p['ab'] and not running:
        base, laps, recall = 0, [], 0
        print('Clear')
        show(0)
    if p['logo'] and laps:
        recall = (recall + 1) % (len(laps) + 1)
        if recall:
            print('Recall %02d %s' % (recall, text(laps[recall - 1])))
    leds(recall or len(laps))
    if recall:
        show(recall)
    elif running:
        show(now() // 100 % 10)
    sleep(10)
