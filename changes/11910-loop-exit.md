In detail:

- **No false latch warning for a loop left with `exit` after it has given its variable (#11910)**, `v := d; exit when a = '1'; v := b;`, in both
  ways to write the exit. The circuit was right.
