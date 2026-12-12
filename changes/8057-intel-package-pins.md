In short:
- New Project on a bare Intel chip (Cyclone IV, Cyclone V, MAX 10) gives every port a pin of its package, not only one its Terasic board wires.

In detail:
- Every Intel package's user I/O, input-only and clock input pins known from Intel's public pin-out files (`scripts/gen-package-io-intel.mjs`, `core/package-io-intel.js`, each file checked by its SHA-256), named as Quartus names them, PIN_A8: a bare chip's default pins taken from all of them, the clock on its first clock input's P pin (#8057).
