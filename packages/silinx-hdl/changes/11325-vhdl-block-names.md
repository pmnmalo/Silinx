In detail:

- **VHDL: a block's declarations are its own (#11325):** the parser gives a block statement as a `generate_if` that is always built (`block: true`), with its label and its declarations; `liftBlocks` of `util.js` gives a module with its blocks made part of it.
- **The design's blocks (#11325):** an elaborated design has the paths of its VHDL blocks in `blocks` (a set; none without a block), and `byOldName` of `util.js` finds what a name kept without the blocks' labels is of.
- **The labels in the synthesis's Verilog (#11603):** a design with labelled VHDL blocks or if-generates has their paths in the attribute `scope_labels` of its module (`labelsText` of `pad-attrs.js`).
