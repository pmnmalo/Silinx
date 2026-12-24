In detail:

- **The power of a die no board has can be measured (#10099):** `scripts/measure-power.mjs --part xc3s1600e --out file` has ISE
  implement the examples for it on the Nexys2-1200's pins (the same package) and writes XPower's figures in that file alone;
  `--fit --from file` gives the die's coefficients, and says so when the runs are too few for them. `SILINX_ISE_REMOTE_DIR` names the folder on the ISE machine. The shipped
  figures are unchanged.
