In detail:

- **An array indexed by an enumeration (#12053)** keeps its index's type whatever is declared after it, so that a literal that a later enumeration has too is the
  index type's, in a choice, an index and a range.
