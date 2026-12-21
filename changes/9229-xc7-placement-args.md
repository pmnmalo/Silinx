In detail:

- **The Vivado timing script's --placement and --routed run nextpnr again (#9229):** `scripts/xc7-timing-vivado.mjs`
  added `--write routed.json` to the open flow's arguments, which write it already; nextpnr refused the option given twice
  before printing a line, and the script said only "nextpnr stopped on an error", Vivado never reached. Its arguments are
  now the open flow's alone (`placementArgs`), and a failed run says nextpnr's last lines, or its arguments when it printed
  none (`nextpnrFailure`). Tests in `test/xc7-timing-routed.test.js`.
