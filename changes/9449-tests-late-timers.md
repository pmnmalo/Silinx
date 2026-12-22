In detail:

- **Three unit tests no longer depend on a timer being on time (#9449):** the interval held while not seen and the automatic
  versions run on node's mock timers, and the relay's limits wait for its count of connections.
