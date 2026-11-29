In detail:

- **ngspice: the server's route takes only the cards Silinx writes; a time limit per run (#6243):** `/api/ngspice`
  (`server/ngspice-routes.js`) accepts a netlist's title and then only the cards `core/circuit-spice.js` writes
  (comments, the elements R, C, D, V, I and B, `.model`, `.tran`, `.end`), its refusal naming the line: an ngspice
  script (a first line `*ng_script`) and every control command (`alias`, `shell`, `source`, `set`…) are refused, no
  longer only the ones a regular expression listed. A run longer than two minutes (`SILINX_NGSPICE_TIMEOUT_MS`) is
  stopped and said, its worker thread ended and another started for the next run (`server/ngspice.js`), so that one
  heavy netlist no longer holds ngspice for every later run.
