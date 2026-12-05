In detail:
- A project whose files are in its device's folder, exported as a Silinx zip with no constraints file written yet and imported back, says nothing missing: its default constraints file in its device's folder (`basys2/constraints/top.ucf`) counts as not written yet, as at the root (Fixes #7308).
