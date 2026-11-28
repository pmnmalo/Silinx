In short:

- **Live sharing:** a follower's page no longer says "Cannot read properties of null (reading 'packages')" when the
  owner's Design tree reaches it as its project opens.

In detail:

- **The Design tree drawn before the project is compiled (#6082):** a follower's page draws the owner's tree
  (web/js/collab-activity.js applyDesign) between its project opened and its compile, which the drawings' check before it
  (#5872) made longer: web/js/design.js renderHierarchy draws then with an empty library (the project's and device's rows,
  its files), the compile drawing it whole again.
