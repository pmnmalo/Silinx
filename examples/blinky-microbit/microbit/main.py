# main.py: the blinky example (the FPGA's: a knight rider and its steps counted) on a BBC micro:bit v2 with its shield,
# in MicroPython.
#   LD0..LD7 : a knight rider (one LED going to and fro), or (SW1) the steps in binary; SW3 inverts them
#   display  : the speed, 0 (the fastest) to 7: 80 / 2^speed steps a second, from 80 to 0.6 (5 at the start, 2.5 a second);
#              bright, dim at each step
#   B / A    : faster / slower
#   logo     : the steps counted, scrolled (0000 to 9999)
#   SW0      : reset (the steps 0000, the knight at LD0)
#   SW2      : pause
from microbit import *

# the shield (bench/bench.circ.json): LD0..LD7 on P0, P1, P2, P8, P9, P12, P13, P14, SW0..SW3 on P15, P16, P19, P20
# (1 when on); buttons A and B and the logo the micro:bit's own
LEDS = [pin0, pin1, pin2, pin8, pin9, pin12, pin13, pin14]
SWS = [pin15, pin16, pin19, pin20]
shown = [None]


def leds(v):
    # (each LED written only when the byte changes)
    if v != shown[0]:
        shown[0] = v
        for i, p in enumerate(LEDS):
            p.write_digital((v >> i) & 1)


def sw(i):
    return SWS[i].read_digital()


pos, way, steps, speed = 0, 1, 0, 5
touched, showing, until = False, None, 0   # (showing: the speed the display shows, dim or not; until: a scroll's end)
last = running_time()
while True:
    if button_b.was_pressed() and speed > 0:
        speed -= 1
    if button_a.was_pressed() and speed < 7:
        speed += 1
    if pin_logo.is_touched() and not touched:
        display.scroll('%04d' % steps, delay=80, wait=False)
        showing, until = None, running_time() + 1800
    touched = pin_logo.is_touched()
    if sw(0):
        pos, way, steps = 0, 1, 0
    elif not sw(2) and running_time() - last >= (1000 << speed) // 80:
        last = running_time()
        steps = (steps + 1) % 10000
        if pos + way < 0 or pos + way > 7:
            way = -way
        pos += way
    v = steps & 0xFF if sw(1) else 1 << pos
    leds(v ^ 0xFF if sw(3) else v)
    if showing != (speed, steps & 1) and running_time() >= until:
        showing = speed, steps & 1
        display.show(speed)
        if steps & 1:
            for i in range(25):
                if display.get_pixel(i % 5, i // 5):
                    display.set_pixel(i % 5, i // 5, 4)
    sleep(10)
