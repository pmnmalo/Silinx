In detail:

- **Events (#8814):**
  - A named event's type is marked (`event: true`).
  - `e.triggered` is a `{ k: 'sigattr', a: 'triggered' }` node, true when the event's last change is in the current
    time step; it carries the event's node, so a wait wakes on it.
  - The Verilog parser reads `->> e` (a nonblocking trigger) and refuses `wait_order`.
