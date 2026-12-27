In detail:

- **`always @*` and a function that loops on a variable of the module (#11183):** a variable that a function called in the block gives a value first is not waited for (`triggersOfStar` in `bound-walk.js`), and `ownVariables` gives each block its own.
