In short:

- **Following a shared project:** the owner's row selected in the Design pane is selected on the follower's page even
  when it arrives while the follower's project is still opening.

In detail:

- **The owner's selection followed once its row is there (#8076):** a follower's page took the owner's Design pane for
  put when the row selected was not on its page yet (its project still opening, its Design pane still filling) and never
  selected it; it now looks for the row again at each look until it is there (`web/js/collab-activity.js`), the pane
  drawn again only when what the owner has changed; a UI test puts the owner's selection before the project is open.
