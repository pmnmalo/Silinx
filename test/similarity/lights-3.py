from machine import Pin, Timer

class Crossing:
    """The crossing's second, counted by a timer; the lamps from it."""
    def __init__(self):
        self.g, self.y, self.r, self.w = (Pin(p, Pin.OUT, value=0) for p in range(2, 6))
        self.b = Pin(7, Pin.IN, Pin.PULL_UP)
        self.b.irq(self.press, Pin.IRQ_FALLING)
        self.count = 0
        self.wanted = False
        self.timer = Timer()
        self.timer.init(period=1000, callback=self.second)

    def press(self, pin):
        self.wanted = True

    def second(self, timer):
        self.count += 1
        if self.count == 5 and not self.wanted:
            self.count = 4
        elif self.count >= 13:
            self.count, self.wanted = 0, False
        self.update()

    def update(self):
        c = self.count
        self.g.value(c < 5)
        self.y.value(5 <= c < 7)
        self.r.value(c >= 7)
        self.w.value(8 <= c < 12)

Crossing().update()
