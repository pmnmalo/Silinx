In detail:

- **CI's unit tests in parts of about the same time again (#10331):** a part was cut at its 90 minutes, every test of it passing,
  on a slow runner with the most of the builds that take several cores. The files' recorded times are refreshed from that run
  (the new files counted for a second or two, some took minutes), and the files past 15 minutes are divided: the examples on
  the Nexys2-500 and on the -1200, the open flow's IOBs and its clocks, and one example more in the first of the Atlys's two
  files. Every test stays.
