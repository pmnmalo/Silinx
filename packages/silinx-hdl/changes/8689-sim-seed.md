In detail:

- **The simulation's seed (#8689):** the Simulator's option `seed` starts `$random` and `$urandom` without a seed
  variable (and `$urandom_range`) from it; without it, from the same value as before. A restart starts them again.
