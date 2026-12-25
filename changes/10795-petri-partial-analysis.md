In short:

- **Petri nets:** an Analysis stopped at its limit no longer says "Deadlocks: none", "safe" or "never fires" of markings it
  did not explore, and a net with no transitions is no longer called live.

In detail:

- **A Petri net's partial Analysis says what it knows (#10795):** stopped at 20,000 markings, its Bounded, Deadlocks, each
  place's most tokens and bits, and each transition are said of the markings explored, or unknown, in the panel and in the
  MCP server's `related_view`; a marking whose successors were not explored is no deadlock in its reachability graph. A
  bound that the places' capacities settle is still said. A net with no transitions: Live, no.
