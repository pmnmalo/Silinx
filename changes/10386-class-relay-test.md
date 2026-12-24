In detail:

- **The test of a class of 30 on the relay no longer depends on the machine's speed (#10386):** the connections' first messages
  are held until all of them are open, so exactly 14 are refused. Two new tests follow the refused ones, as a class joins and as all its
  connections are made again at once: all 30 end in, by themselves.
