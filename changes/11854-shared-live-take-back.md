In short:

- **A device's change that fails halfway in a project shared live is taken back whole:** the bench could keep the new board, and Undo offered a step for a change that was not made.

In detail:

- **A project shared live is read as it is on the disk (#11854):** sharing read it again after each write as an opening, which names the bench's device by its folder. So did the page, told that a file had changed on the disk, even while a command ran. In the middle of Change…, that write made its Undo refuse the bench ("changed since in the same places"). `silinx.json` put back by such an Undo keeps the order of its fields, and one that differs in that order alone makes no Undo step.
- **The browser edition (#11854):** a project read in the middle of a command was migrated as at an opening, though the command asked for it as it is.
