# main.py: the uart example (the FPGA's: serial communication with a terminal) on a BBC micro:bit v2 with its shield, in
# MicroPython, on its USB serial port (its console, uart's by default): each character received is sent back (an echo),
# and shown.
#   console  : what you type comes back
#   display  : the last character received
#   LD7..LD0 : the last character received, in binary
#   A        : sends the message "Hello from Silinx!" and a line's end (CR LF)
#   B        : the characters received, counted, scrolled
from microbit import *

# the shield (bench/bench.circ.json): LD0..LD7 on P0, P1, P2, P8, P9, P12, P13, P14, SW0..SW3 on P15, P16, P19, P20
# (1 when on); buttons A and B and the logo the micro:bit's own
LEDS = [pin0, pin1, pin2, pin8, pin9, pin12, pin13, pin14]
shown = [None]


def leds(v):
    # (each LED written only when the byte changes)
    if v != shown[0]:
        shown[0] = v
        for i, p in enumerate(LEDS):
            p.write_digital((v >> i) & 1)


uart.init(115200)   # (its USB serial port: no tx nor rx given)
count, last = 0, None
while True:
    if button_a.was_pressed():
        uart.write('Hello from Silinx!\r\n')
    if button_b.was_pressed():
        display.scroll(str(count), delay=80, wait=False)
    while uart.any():
        c = uart.read(1)
        uart.write(c)
        count, last = count + 1, c
        leds(c[0])
        display.show(chr(c[0]) if 32 <= c[0] < 127 else '?')
    sleep(10)
