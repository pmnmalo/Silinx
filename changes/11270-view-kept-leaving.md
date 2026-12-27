In short:

- **A project's open documents come back:** a tab of the side panel clicked just as you left the project no longer makes
  Silinx forget them.

In detail:

- **The view of a project being left (#11270):** it is held from the closing of its documents until the next project is read,
  and released when the opening fails or is refused, or the project is closed.
