In detail:

- **nextpnr-himbaechel-gowin's false hold checks on a single-port block RAM's port B (Part of #6847):** nextpnr's Gowin timing
  model checks a 32/36-bit SP / SPX9's port B address (ADB0..13, the copy of port A its packer makes) four times over
  (nextpnr's issue #1803, fixed upstream by 538fd34 after YoWASP's last package), which a short path fails while port A's own
  check on the same nets is met. When nextpnr shows every hold violation it counts and each is one of those, Place & Route runs
  again with `--timing-allow-fail`, as for a missed clock, and gives one warning instead of nextpnr's (`gowin-hold.js`). Any
  other hold violation, or more counted than shown (nextpnr shows the ten worst), still fails it. micro80's microcode ROM on the
  GW2AR-18C and the GW5A-25A has 36 of them, ten shown, so micro80 stays out of the Tang Nano 20K's and the Tang Primer 25K's
  examples until a YoWASP package has 538fd34. Tests: gowin-hold (the flow through a stand-in for nextpnr).
