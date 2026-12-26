In detail:

- **One run for Quartus and Vivado (#11032):** the job of an implementation (the build folder, `run.sh` in its mode, the
  reports) was written twice; it is in `server/vendor-run.js`, each tool keeping its own configuration, environment and
  reports. No change of behaviour.
