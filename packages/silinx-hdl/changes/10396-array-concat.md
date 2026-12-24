In detail:

- **VHDL's `&` of arrays that are not of bits (#10396)**: a node of its own (`acat`), simulated, and written word by word in the synthesis input where an array is assigned.
- **The synthesis input of an array copied over itself (#10456)** keeps the words that it reads before it writes them.
