# The Cortex-A9 emulator's reference

What `test/cortexa-programs.test.js` checks `packages/silinx-cortexa` against
([#4690](https://github.com/pmnmalo/Silinx/issues/4690)). `programs.c` is Silinx's own. `expected.json` is what it prints
when it is built and run on another computer, apart from the emulator:

```bash
cc -DNATIVE -O2 -ffp-contract=off -o programs programs.c && ./programs > expected.json
```

It was made on an arm64 Mac with Apple's clang. `-O0`, `-O2` and `-O1 -fsanitize=undefined` print the same, the last
with no undefined behaviour reported. SHA-256's digest of "abc" and CRC-32's check value are published ones, in the test.

The tests compile it with clang. To try GCC's code too, build it with `arm-none-eabi-gcc` (`silinx/arm-none-eabi:12.2`'s; a command not tried yet):

```bash
arm-none-eabi-gcc -mcpu=cortex-a9 -marm -mfloat-abi=soft -mno-unaligned-access -O2 -ffreestanding -nostartfiles --specs=nosys.specs -Wl,-e,sha_abc -o programs.elf programs.c
```
