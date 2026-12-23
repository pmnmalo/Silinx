from machine import Pin
import time

# a dictionary of the states: their lamps, their time, the next one
STATES = {
    'cars': ((1, 0, 0, 0), 5000, 'slow'),
    'slow': ((0, 1, 0, 0), 2000, 'stop'),
    'stop': ((0, 0, 1, 0), 1000, 'walk'),
    'walk': ((0, 0, 1, 1), 4000, 'clear'),
    'clear': ((0, 0, 1, 0), 1000, 'cars'),
}
lamps = [Pin(n, Pin.OUT) for n in (2, 3, 4, 5)]
button = Pin(7, Pin.IN, Pin.PULL_UP)
name = 'cars'
since = time.ticks_ms()
asked = False

while True:
    values, wait, following = STATES[name]
    for lamp, value in zip(lamps, values):
        lamp.value(value)
    if button.value() == 0:
        asked = True
    if time.ticks_diff(time.ticks_ms(), since) >= wait and (name != 'cars' or asked):
        if name == 'walk':
            asked = False
        name = following
        since = time.ticks_ms()
    time.sleep_ms(10)
