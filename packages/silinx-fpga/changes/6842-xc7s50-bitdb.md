In detail:

- **The Spartan-7 XC7S50's bit database (#6842):** `research/xc7/build-db.mjs` reads prjxray-db's `spartan7` folder for
  an `xc7s` part; `bitdb/xc7/xc7s50csga324-1.json.gz` and `xc7s50csga324-2.json.gz` (prjxray-db 0a0added, the two speed
  grades the same but for the part's name), the Arty S7-50's, RealDigital's Boolean Board's and Urbana's part. The family
  is still AMD Vivado's alone until nextpnr's chip database of the xc7s50 is released. Its BSCAN tile the Artix-7's
  (`xc7BscanTile`: X46Y124). Tests: xc7-bitstream (an empty design's .bit, UG470's length), open-flow-xc7-server, boards-realdigital.
