In detail:

- **Two UI tests follow what main does now (#7849):** mode-parts expected #6809's rule (a circuit other than the bench
  has no Boards, Chips nor Instruments), which #7716 changed: the bench's circuits (`src/`) hold them too, a device's
  own circuit none; bench-shape expected a new Circuit project's bench to be a half breadboard and its supply, a full
  breadboard since bb1580d66, the supply first. Tests only.
