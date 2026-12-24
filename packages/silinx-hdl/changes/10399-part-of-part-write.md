In detail:

- **A bit or a slice of a part (#10399)**, written: a record's field, a packed struct's member, a packed array's element, an alias of a slice. The synthesis input selects it from the whole signal
  (`q[7]`, not `q[7:4][3]`, which Yosys drops or puts in other bits). An index past the part writes nothing.
