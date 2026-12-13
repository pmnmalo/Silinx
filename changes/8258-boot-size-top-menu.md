In detail:

- **Start-up back under its budget (#8258):** after #8228 the eager bundle measured 3651 KiB, over its budget of 3650
  KiB. Set as Top Module and Unset as Top Module now load on their first use from web/js/project-top-ui.js, and
  web/js/design.js keeps `setTop` and `unsetTop` as their names. Share Project…'s module, web/js/share-how.js, is no
  longer loaded at start-up for its `canShare` alone. The bundle now measures 3646 KiB. Test: boot-size.
