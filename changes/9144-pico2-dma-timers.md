In short:

- The emulated Pico 2 plays CircuitPython's audio (`audiopwmio`): the DMA's pacing timers move its samples.

In detail:

- **A Pico 2's DMA pacing timers (#9144):** silinx-cortexm's RP2350 DMA models its four pacing timers, so a channel
  paced at a sample rate runs (CircuitPython's `audiopwmio`, MicroPython's `rp2.DMA`, the Pico SDK's
  `dma_timer_set_fraction`).
