In detail:

- **The ports count their pulls (#10395, src/ports.js):** `cpu.ports.pulls`, a number that changes whenever a pin begins or
  ceases to be only pulled, so that who draws its circuit looks at its pulls only then.
