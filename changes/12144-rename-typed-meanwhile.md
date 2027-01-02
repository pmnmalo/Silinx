In short:

- **Rename… of an open file:** what is typed or drawn in it while the command is running is no longer lost.

In detail:

- **What is typed or drawn in a file while its Rename… runs (#12144)** was thrown away as its document closed, unsaid: a while, on a slow server or in a
  large project. It is now in the renamed file, and a drawing's HDL is made of it. The rename of a module, whose files'
  new texts are made by then, renames nothing and says so. A symbol
  changed meanwhile is saved too.
