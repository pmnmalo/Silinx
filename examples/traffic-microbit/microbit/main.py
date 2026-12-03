# main.py: the traffic example (the FPGA's: a pedestrian crossing) on a BBC micro:bit v2 with its shield, in MicroPython.
# The cars have green until a pedestrian presses A; then (after at least 5 s of green) yellow 2 s, all red 1 s, the
# pedestrians' green 5 s, their green blinking 3 s (the seconds left to cross on the display, 8 to 1), all red 1 s, and
# the cars' green again.
#   LD7 / LD6 / LD5 : the cars' red / yellow / green
#   LD1 / LD0       : the pedestrians' red / green
#   display         : a pedestrian waiting (the request), walking (the seconds left to cross: 8 to 1), or none
#   A               : "press to cross": remembered until the pedestrians get their green
#   SW0             : reset
#   SW1             : night mode: the cars' yellow flashes, the pedestrians' lamps are off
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
    # (the display written only when what it shows changes: a digit, an image or nothing)
    if x != shown[1]:
        shown[1] = x
        if x is None:
            display.clear()
        else:
            display.show(x)


def sw(i):
    return SWS[i].read_digital()


NAMES = ('Cars: green', 'Cars: yellow', 'All red', 'Walk', 'Walk: hurry', 'All red', 'Night')
LENGTH = (5, 2, 1, 5, 3, 1, 0)
LAMPS = (0x22, 0x42, 0x82, 0x81, 0x81, 0x82, 0x40)
CARS, WALK, WALK_END, NIGHT = 0, 3, 4, 6
phase, start, request = CARS, running_time(), False


def enter(p):
    global phase, start
    phase, start = p, running_time()
    print(NAMES[p])


while True:
    if button_a.was_pressed():
        request = True
    if sw(0):
        enter(CARS)
        request = False
    elif sw(1) != (phase == NIGHT):
        enter(NIGHT if sw(1) else CARS)
    t = running_time() - start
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
    show(left if phase in (WALK, WALK_END) else Image.STICKFIGURE if request else None)
    sleep(10)
