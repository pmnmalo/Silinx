# main.py: the BBC micro:bit's program of the uart-fpga-microbit example, in MicroPython. Its uart on P1 (TX) and P2 (RX)
# at 9600 baud, 8N1, cabled to the FPGA's: it sends "Hello from the micro:bit!" CR LF to the FPGA, which echoes each byte
# back and shows it (its LEDs and its display); each line that comes back turns the heart on the micro:bit's display
# over (a big one, a small one). The FPGA's BTN0 sends its own message: a line too. A sends the message again; B scrolls
# the lines come back, counted. (Its uart on its pins, its USB serial port is not its console any more, as on the real
# micro:bit: what it says, it says on its display.)
from microbit import *

uart.init(9600, tx=pin1, rx=pin2)
big, lines = True, 0
display.show(Image.HEART)
uart.write("Hello from the micro:bit!\r\n")
while True:
    if button_a.was_pressed():
        uart.write("Hello from the micro:bit!\r\n")
    if button_b.was_pressed():
        display.scroll(str(lines), delay=80)
        display.show(Image.HEART if big else Image.HEART_SMALL)
    data = uart.read(1)
    if data == b"\n":
        big, lines = not big, lines + 1
        display.show(Image.HEART if big else Image.HEART_SMALL)
    sleep(1)
