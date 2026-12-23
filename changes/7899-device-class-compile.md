In detail:

- **A firmware's compiler by its build's name (#7899):** Build All and a node's Build on the local server take what makes
  a firmware from the build plan's own `build` (`core/device-classes.js` BUILDS), where they asked again for the node's
  architecture; whether a board's program is compiled at all is the registry's too. No change in what Silinx does.
