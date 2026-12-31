In short:

- **A project edited live:** an editor who changes only the case of a drawing's name no longer deletes the drawing.

In detail:

- **An editor's rename of a drawing to another spelling of its name (#12092),** `m.fsm.json` to `M.fsm.json`, was not taken by the owner, but the
  drawing was deleted from the owner's disk all the same. It stays now, under its name, with what the editor drew in it; a generated HDL
  file too.
