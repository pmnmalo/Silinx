In short:

- The emulated Pico 2 runs PWM and the ADC: MicroPython's `machine.PWM` and `machine.ADC`, CircuitPython's `pwmio`,
  `analogio` and `analogbufio`.

In detail:

- **A Pico 2's PWM and ADC (#9138, #9139):** silinx-cortexm models the RP2350's PWM (its slices' outputs on the pins,
  their interrupts and DREQs) and its ADC (GP26-GP29 and the temperature sensor, its FIFO, its interrupt and DREQ), so
  a program's PWM drives its pin on the bench and its ADC reads a pin's level (0 V or 3.3 V) and 27 °C; their fidelity
  notes and the specification follow.
