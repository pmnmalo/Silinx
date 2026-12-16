In detail:

- **The lock example's UI test waits for the New Project wizard's bench (#8727):** it waits for the example's bench opened,
  the wizard's last step, before simulating, as the selftest example's does (#8377): opened after ISim, the bench's tab
  would hide ISim's.
