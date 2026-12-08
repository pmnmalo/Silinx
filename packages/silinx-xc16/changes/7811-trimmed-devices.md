In short:

- A program builds about ten times faster: the devices' database the tools read on every run holds the board's device
  alone, 19.6 KB where it was 12.9 MB.

In detail:

- **The devices' database trimmed (#7811):** `build/devices.mjs`, a step of `build.sh`, writes XC16's `c30_device.info`
  with the package's devices' records alone (the PIC24FJ1024GB610's: the device, its vectors, its memories, its
  configuration words' addresses, its CodeGuard settings; and those of no device), byte for byte as the archive's, in its
  order, under the same header. 12,860,785 bytes become 19,645 (gzip 883 KB to 2.3 KB, brotli 215 KB to 1.7 KB); `cc1` on
  an empty file takes 10 ms where it took 101, a small program's build 21 ms where it took 197 (Node, the median of 7).
  Every oracle program's `.hex` and messages are still XC16's own, at every level.
