In detail:

- **The UI tests' Chrome on a fast connection, whatever the machine's network (#8833):** the harness starts Chrome with its
  connection estimated as 4G. Chrome had guessed a slow one (3G) on some nights, and the browser edition does not
  download what Implement needs in the background on a slow connection, so the standalone tests that wait for that
  download (#967 #4628, #1051) timed out. Those tests now check the connection first.
