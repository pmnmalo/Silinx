In detail:

- **A pin's own drive heard back (#6647, phase 6):** Stm32Node keeps each pin's last drives. An input event whose value
  the part drove in the last 50 µs (`ECHO_PS`) is its own echo, sent back by a circuit around it, and no short circuit
  when the part has changed the pin since. `Stm32.setInput` takes `{ echo }`, and a pin changed by the part while its
  outside level is its old drive is the same. A level the part did not drive of late is still a short, said.
