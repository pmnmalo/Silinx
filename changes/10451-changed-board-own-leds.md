In short:

- **A device's board changed for one whose own LEDs come first** has its `led` on them, as a new project has; before, they stayed on
  its header with the level of the board's own.

In detail:

- **Change…, `change_device` (#10451):** the pins of a resource whose board's own parts come first (`first`) are those Auto-assign
  from Board gives, not the header's of the same number, which the top's `LED_LOW` did not fit (blinky-fpga changed from the
  Basys2 to the Colorlight i5). Test: device-change.
