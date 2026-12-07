In short:

- Renaming a drawing's signal no longer warns that no version of the project was kept: the version is kept before it.

In detail:

- **The version kept before a signal's rename accepted by the server (#7691):** Rename Signal in HDL asks for a version
  of reason before-rename (#7644), which the versions route refused ("no version of the project kept before it"), so the
  rename went ahead with no version kept. server/version-routes.js now accepts it. test/server-versions.test.js checks that
  every reason the page asks for (web/js/versions-risky.js) is accepted; the UI test fsm-layout renames the reset when its
  field is left and undoes it with Edit ▸ Undo Rename Signal, as #7644 made it.
