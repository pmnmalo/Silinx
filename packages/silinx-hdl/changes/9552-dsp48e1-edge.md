In detail:

- **The DSP48E1 model's registers on the clock's rising edge (#9552):** they took their inputs on the falling one (with
  IS_CLK_INVERTED, on the rising one): the edge was a signal, read a delta before it had its value; a variable now. Test:
  unisim-xc7.
