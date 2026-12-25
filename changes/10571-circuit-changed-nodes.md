In short:

- **Try it of a bench with an SPI or I²C part runs faster:** the ADC example's (adc-pmod) about 1.7 times.

In detail:

- **A circuit's change works out the nodes it touches (#10571):** the levels of the nodes whose drivers changed are worked out again, not
  every node's; every one's after a contact opens or closes, or with a chip that holds switches. The levels are the same.
