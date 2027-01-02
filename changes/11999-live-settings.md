In short:

- **A project edited live, two people changing its settings at once:** both changes are kept.

In detail:

- **An editor's change of the project's settings (#11999)** was written whole over the owner's `silinx.json`, so a setting changed by someone
  else at the same moment went back to what it was, unsaid. It is now merged with it field by field; an editor with an earlier Silinx, as before.
