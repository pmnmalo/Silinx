In short:

- **Verilog: designs that assign a concatenation with a bit at a variable index, build them again.** `{q[k], q[7]} <= x;` was built wrong with the Silinx toolchain (Yosys's warning "multiple
  conflicting drivers" said something of it); the test benches' simulation was right.

In detail:

- **A concatenation assigned with a part at a variable position (#10406)**, `{q[k], q[7]} <= …`, `{q[k +: 2], r} = …`, a memory's word at a variable index: Yosys builds it wrong, so its parts are given to
  it one by one, in the concatenation's order, the value of a blocking one kept first (it may read what it writes: `{q[k], r[0]} = {r[0], q[k]}`). One of constant parts is written as
  before. A blocking one with an index that an earlier part of it assigns is refused by a message.
