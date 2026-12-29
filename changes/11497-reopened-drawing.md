In detail:

- **The drawings' saves test no longer depends on when a drawing opened again is looked at on the disk (#11497):** its second change
  is made before the other program writes; a test of its own holds that look and tries both orders: with no change in the
  editor the newer drawing is shown and nothing is asked, with one it is asked about and not written over.
