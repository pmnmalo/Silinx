In short:
- A project never simulated, or never implemented, opens with no error (404) in the browser's console.

In detail:
- A project's kept state (its simulations', `build/simulation.json`, and its processes', `build/silinx-status.json`) is asked for as
  a file that may not be there: the server answers that there is none (a 204) instead of refusing the request, at the opening and
  before a first run is kept; so is a file a kept run used that is gone. The browser edition reads them the same way (#11496).
