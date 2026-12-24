In detail:

- **A UI test corrected (#10507):** `test/ui/import-zip-bytes.test.js` waits for the import's own line in the console
  before it reads the warnings written after it; on a slow machine it read them too early. No change in what Silinx does.
