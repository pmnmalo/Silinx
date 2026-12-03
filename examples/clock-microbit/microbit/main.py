# main.py: the clock example (the FPGA's: a digital clock set with the buttons) on a BBC micro:bit v2 with its shield, in
# MicroPython.
#   display : the time, HH:MM (or MM:SS), scrolled again and again
#   console : the time, each minute (and each change of a button), HH:MM:SS
#   A       : hours + 1
#   B       : minutes + 1
#   logo    : seconds to 0 (touch it when the minute changes on another clock: synchronised)
#   A and B : minutes and seconds (MM:SS) instead of hours and minutes, and back
#   SW0     : reset (00:00)
#   SW1     : 12-hour time (1:00 to 12:59; LD6 lit after noon); 24-hour when off
#   LD5-LD0 : the seconds, in binary; LD7 blinks with the seconds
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


def sw(i):
    return SWS[i].read_digital()


class Presses:
    # A, B, A and B together, the logo: each press once, counted on its release (A and B together not A's nor B's)
    def __init__(self):
        self.held = (False, False, False)
        self.both = False

    def take(self):
        a, b, logo = button_a.is_pressed(), button_b.is_pressed(), pin_logo.is_touched()
        if a and b:
            self.both = True
        out = {'logo': logo and not self.held[2], 'ab': self.both and not a and not b,
               'a': self.held[0] and not a and not b and not self.both, 'b': self.held[1] and not b and not a and not self.both}
        if not a and not b:
            self.both = False
        self.held = (a, b, logo)
        return out


presses = Presses()
h, m, s, mmss = 0, 0, 0, False
tick = running_time()
said = None
while True:
    p = presses.take()
    if sw(0):
        h, m, s = 0, 0, 0
        tick = running_time()
    if p['a']:
        h = (h + 1) % 24
    if p['b']:
        m = (m + 1) % 60
    if p['logo']:
        s, tick = 0, running_time()
    if p['ab']:
        mmss = not mmss
    while running_time() - tick >= 1000:
        tick += 1000
        s += 1
        if s == 60:
            s, m = 0, m + 1
            if m == 60:
                m, h = 0, (h + 1) % 24
    first = running_time() - tick < 500
    hh = (h % 12 or 12) if sw(1) else h
    leds(s | (0x40 if sw(1) and h >= 12 else 0) | (0x80 if first else 0))
    a, c = (m, s) if mmss else (hh, m)
    now = '%02d:%02d' % (a, c)
    # (the display's text scrolled again when it changes; the time said each minute and each change)
    if now != shown[1]:
        shown[1] = now
        display.scroll(now, delay=80, wait=False, loop=True)
    if (h, m, mmss, sw(1)) != said:
        said = (h, m, mmss, sw(1))
        print('%02d:%02d:%02d%s' % (hh, m, s, (' PM' if h >= 12 else ' AM') if sw(1) else ''))
    sleep(10)
