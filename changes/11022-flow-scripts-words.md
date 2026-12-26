In detail:

- **The test of the flow scripts' own words reads every module of the server (#11022):** it read four files by name and
  failed once ISE's script was in `server/ise-scripts.js`; it now names the four tools whose message it expects, wherever
  their scripts are.
