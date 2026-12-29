In detail:

- **A project's rename stopped halfway leaves no trust behind (#11407):** the record that a project is trusted stays with the
  project's own folder when its rename is stopped, taken back, or cannot be put back: under the name the folder has, never at
  the other name.
