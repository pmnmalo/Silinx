In detail:

- **SystemVerilog's strings, queues and associative arrays in the waves (#8782):** the simulator records them (a queue's
  element write a new array, not the recorded one changed; sameDeep compares associative arrays by their contents);
  src/values.js's `svText` and `isSvType` give their text; `toVCD` writes them as `string` variables.
