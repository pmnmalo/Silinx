In detail:

- **The outputs of a Cyclone V PLL, by its reference's pin (#9614):** the 5CSEBA6U23I7's place and route takes four from V11, V12,
  E11 and D12 and eight from Y13, Y15, W21 and Y24 (`cyclone5-pll-pins.js`, measured with nextpnr-mistral 0.2.0); more used is
  an error before it starts, naming the PLL, the pin and the number, with what to do. `boardPllClocks(model, board)` gives a
  board's clocks with their numbers.
