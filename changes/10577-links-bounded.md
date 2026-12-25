In short:

- **Try it left running keeps to its memory:** a bench whose signals never rest no longer grows for as long as it runs.

In detail:

- **Try it on the bench keeps a bounded number of each link's changes, and no node's inputs (#10577):** the last 50,000 to 100,000 changes of
  each link; an SPI or I²C link between two devices keeps them all, its transfers read from the run's start. The inputs given to each node,
  kept to save its state, which Try it never does, are not kept. Simulate keeps all of it, as before. The bytes, the counts and the messages
  are the same.
