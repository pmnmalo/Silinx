In detail:

- **The PIC32's AD1CON1: a program clears DONE and cannot set it (#10984)**, as the family manual has it (DS61104E,
  register 17-1). A 1 written set it with no conversion made.
