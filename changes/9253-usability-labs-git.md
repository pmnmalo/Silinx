In detail:

- **Usability: a guided lab, an exercise, a project shared (#9253, area E):**
  - `test/usability/labs.test.js`: gates-fpga's First steps followed to its end, its output drawn in the schematic from a
    wrong net and then from the right one, its pin typed in the constraints; the counter4 exercise graded on a wrong
    design and on the right one.
  - `test/usability/collab-git.test.js`: a project opened from a (local) GitHub repository, committed, pushed, pulled, a
    branch, a conflict in its state diagram resolved; a student's copy merged into the teacher's project and the merge
    undone; a project open in two tabs.
  - Every step checks the project's state, the Errors and Warnings tabs and the console's lines, in English and in
    Portuguese. The messages that stay in their tabs after a success are asserted as they are, by name (#9332).
