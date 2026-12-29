In short:

- **A project's open documents come back:** a tab of the side panel clicked just as you left the project no longer makes
  Silinx forget them.

In detail:

- **The view of a project being left (#11270):** it is held from the closing of its documents until the next project is read,
  and released when the opening fails or is refused, or the project is closed.
- **The Usability test of the verification (part of #11261)** waits for the simulator's first run before it reads it, as the
  wizards', the phone's and the keyboard's.
- **The UI test of the projects' trees (part of #11282)** expects a single device's row in the Simulation tab too, as the
  Implementation tab's.
