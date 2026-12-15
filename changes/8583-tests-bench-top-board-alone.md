In detail:

- **Three UI tests follow the bench as the top with a processor board alone on it (#8583):** since #8555 the project's
  row is the bench's even when a processor board is alone on it. processor-implement's Uno expects Build Plan and
  Connected Boards under the project's row, the Explorer 16/32's device-source-tags test expects the bench's own
  [Add Source] above the board's, and system-emu-usb's Uno expects the project's row to be the bench.
