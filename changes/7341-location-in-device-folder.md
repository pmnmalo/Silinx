In detail:
- New Source with a Location typed outside a single device's folder (`fsm`) writes the file in that folder (`basys2/fsm/`), where it stays, instead of at the project's root, from which the project's move took it away and the wizard could not open it; `labs/` and `build/` as typed (Fixes #7341).
