In detail:

- **The text editor's read-only notice its bar's last element again (#6524):** the ⋮ menu (#6426) was appended after the
  bar's notices (a followed project's "Read-only, following …", "Not in sync with …", the phone's); it goes after the
  bar's tools now, before its notices, as in every toolbar (drawn at the bar's right end by the CSS, nothing moves on
  the screen). `test/ui/collab.test.js` (#3181, failing on main), `test/ui/editor-view.test.js`.
