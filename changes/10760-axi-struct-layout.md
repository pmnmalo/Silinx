In short:

- **Silinx HLS: a struct with an array in it, on `m_axi`,** is read and written where C has it in memory; the array's
  elements went to other members' addresses.

In detail:

- **A struct argument on an AXI master laid out as C's (#10760):** when its members are memories of their own (a struct with
  a `float`, or `DISAGGREGATE`), each is at its `offsetof`, a member array's elements one after the other inside the struct,
  the structs `sizeof` apart. An array's elements were a struct apart, over the other members', in hardware only: the
  co-simulation's memory had the same addresses, and now has C's.
