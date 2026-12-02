In detail:

- **A bench part's node setting no longer set back by a stale change (#6917):** in the Circuit editor's Properties, a node
  setting's change (a microcontroller's firmware, an FPGA's top module…) waits for `core/bench-node.js` to load; when the
  Properties were drawn again meanwhile, still showing the part as it was, a change on the new field set that old value
  back over the one waiting (system-bench-only's node settings test failed under load, on PR 6907's checks). A field's
  change to the value it was drawn with now sets nothing (web/js/circuit-node-props.js; a USB serial's too). Tests: UI
  system-bench-only (new: two changes in one tick, the second on the field drawn again; fails on the old code; the file
  five times with SILINX_UI_THROTTLE=4, green).
