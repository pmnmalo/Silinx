In detail:

- **The UI tests hierarchy-order and fpgaview put their sources in the device's folder (#7690, #7693):** they wrote them
  at the root's src/ and sim/, which are the bench's own modules since #7429, so the Design pane showed them under the
  bench, with no top first and nothing selected under the device.
- **test/timings.json drops test/ui/new-source-location.test.js (#7697, #7698, #7694):** the file is gone since #7615,
  and test/test-shard.test.js refuses a timing for a file that no longer exists.
