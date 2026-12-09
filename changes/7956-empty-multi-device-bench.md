In short:

- A new multi-device project's empty bench has its Cable tool again, and a board placed on it becomes one of its devices.

In detail:

- **A multi-device project's bench holding no device yet is its System's again (#7956):** since the Design pane reads what the bench holds (#7925), an empty bench was read as a circuit's whatever the project, so its Cable tool was hidden, a board placed added no node and Simulate Bench did not start; it is read by the project's description until that description's kind goes (#7925), the Design pane still showing the bench's own modules under the project's row.
