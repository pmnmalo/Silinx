In detail:

- **Constrained random: `inside` on a wide variable (#8827):** `a inside {[40:41]}` on a 32-bit variable was never solved, because the engine guessed over the whole range. Its values are now drawn from the set, and an empty set is a named conflict.
