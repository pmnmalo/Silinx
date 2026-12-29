In detail:

- **Robustness audit (#11260):** what Silinx does with damaged and very large files, when the local server is stopped in the middle of a command and
  when the disk is full, after a power cut (imitated), in WebKit, in Firefox and on a tablet (imitated) (`docs/audits/2026-12-28-robustness-audit.md`); two tests kept, damaged files read by each reader and the server stopped at
  each change it makes to the disk.
