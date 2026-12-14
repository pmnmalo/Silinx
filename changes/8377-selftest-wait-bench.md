In detail:

- **The selftest example's UI test mended (#8377):** it waits for the New Project wizard's last step, the example's bench
  opened, before simulating (opened after ISim, the bench's tab hid ISim's and the test timed out now and then), and for the
  Design pane's rows to be drawn before comparing them.
