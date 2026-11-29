In short:

- A long Simulate System or System Emulator run no longer gets slower with every byte its links send.

In detail:

- **A System run's reports: what is new alone (#6247):** each report of a run (every 5 ms slice of Simulate System,
  every frame of the System Emulator) decoded each UART link's whole history again, built each terminal's whole text,
  and sent it all to the page, so a long run got slower and bigger with every byte. `core/system-decode.js`'s
  `linkTraffic` now keeps each link's decoder and feeds it only the changes since the last report; the frame under way
  is flushed on a copy. The System's worker (`core/system-host.js`) posts each slice's new bytes and terminal text
  alone (`core/system-run.js` systemReport's `since`, `core/system-report-delta.js`). The page
  (`web/js/system-remote.js` mergeReport) keeps each wire's last 200 bytes, its count, and each terminal's last 20 000
  characters. The MCP's simulate reports the whole run as before. Tests: `test/system-decode.test.js` (against the
  whole history's decode at random cuts, each change fed once) and `test/system-report-delta.test.js` (a run in slices
  merged gives the whole report's bytes and text, each byte posted once; the host's states; a console cleared).
