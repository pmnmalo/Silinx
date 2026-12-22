In short:

- **Shared projects:** a change an editor makes in the moment someone else joins is no longer missing from the
  newcomer's copy.

In detail:

- **An edit that reaches a newcomer before the whole document (#9154):** the room sends it at once, while the owner's
  answer to the join, made before it, is still on its way. With no list of the editors yet to check it with, the
  newcomer dropped it, and nothing sent it again: that change, and all that editor wrote after it, never showed there. It
  is now kept (`core/collab-early.js`) and checked once the document is here.
