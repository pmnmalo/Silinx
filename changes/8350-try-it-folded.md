In detail:

- **A circuit's Try it with every side panel folded (#8350):** a UI test starts the breadboard example's Try it with the
  task view's side panel, the console, its Parts and its Properties folded, and checks that its clock ticks and its LEDs
  light; the documentation's try-it screenshot folds them before starting again. The stand-still reported came from
  the screenshot's own wait (an exact count of lit LEDs), not from Try it: the same steps run on the code of the time.
