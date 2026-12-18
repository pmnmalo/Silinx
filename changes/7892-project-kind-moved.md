In detail:

- **`core/project-kind.js` moved (#7892, a move with no change of behaviour):** a new project's rules (the examples
  offered, why a start or an example is refused, a new project's silinx.json made a circuit's or a multi-device one's)
  into `core/project-start.js`, with the starts; the messages of a project with no device on its bench and `ownBench`
  into `core/project-devices.js`, with `systemOnBench`; `devicesInFoldersOf` (#8948) into `core/devices-in-folders.js`;
  its importers import them from there. New Project's web modules
  renamed: `web/js/project-start-step.js`, `web/js/project-start-ui.js` and `web/js/project-device-flag.js`
  (`project-kind-*.js` before). The next change of #7892 takes the kind out of their words and of `POST /projects`.
