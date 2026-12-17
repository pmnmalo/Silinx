In detail:

- **Constrained random: `solve … before` and `dist` (#8825):** a variable named first in `solve … before` ignored its own `dist`, so its values came out uniform. It now follows the `dist`'s weights. A conflict's message also names each constraint only once.
