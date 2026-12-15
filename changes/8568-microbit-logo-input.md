In detail:

- **circuit-mcu-parts' micro:bit test expects its touch logo (#8568):** it waited for two inputs on the micro:bit's
  drawing while Try it runs, its buttons A and B; since #8536 its touch logo is a third (held while pressed), as the
  specification says and test/ui/microbit.test.js asserts.
