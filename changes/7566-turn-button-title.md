In detail:

- **The UI tests and the Circuit editor's Turn (#7566):** #7518 renamed its tip "Turn the selection a quarter clockwise
  (R)" (several items turned together); circuit-rotate still clicked the button by its old tip ("Turn the selected
  part"), and phone-readonly's list of editing tools hidden on a phone did not know the new one. Both follow it.
