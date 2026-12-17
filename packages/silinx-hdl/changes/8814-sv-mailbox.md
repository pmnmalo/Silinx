In detail:

- **Mailboxes and semaphores (#8814):** `sv-mailbox.js`, loaded with the classes:
  - `mailbox`, `mailbox #(T)` (a class per T) and `semaphore` are built-in class types (`cls.builtin`).
  - The methods that wait are a statement node `{ k: 'svtask' }`, which yields on the object's own signal; the others
    are `{ k: 'svc', op: 'bcall' }`, and `new` is `op: 'bnew'`.
  - The Verilog parser reads both words as type names and no longer refuses them.
