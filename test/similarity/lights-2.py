import machine
import utime

green = machine.Pin(2, machine.Pin.OUT)
yellow = machine.Pin(3, machine.Pin.OUT)
red = machine.Pin(4, machine.Pin.OUT)
walk = machine.Pin(5, machine.Pin.OUT)
btn = machine.Pin(7, machine.Pin.IN, machine.Pin.PULL_UP)

def cars_go():
    walk.off()
    red.off()
    yellow.off()
    green.on()

def cars_stop():
    green.off()
    yellow.on()
    utime.sleep(2)
    yellow.off()
    red.on()
    utime.sleep(1)

def people_go():
    walk.on()
    utime.sleep(4)
    walk.off()
    utime.sleep(1)

cars_go()
while True:
    if not btn.value():
        cars_stop()
        people_go()
        cars_go()
        utime.sleep(5)
