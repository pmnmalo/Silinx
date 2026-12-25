In short:

- **State diagram:** a state's or a transition's look that is not valid no longer stops the HDL: it is a warning.

In detail:

- **A look that is not valid is a warning (#10797):** a colour, width or font of a diagram's file that is not one is drawn as
  the default look, and Check State Diagram warns of it; the HDL, which never depended on it, is made.
