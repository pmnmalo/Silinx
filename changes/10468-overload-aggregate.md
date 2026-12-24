In detail:

- **VHDL: an overloaded function or procedure given an aggregate (#10468)**, `f((1, 2))`, called the last one declared, whatever the aggregate's elements, with no message: it was
  taken as a vector of bits. The one whose parameter the aggregate fits is called: by its elements' types, their number, and a record's fields.
