In detail:

- **The ESP32's MicroPython, its build with Emscripten 7.0.5 (part of #11271):** `scripts/micropython-wasm/build.sh` takes emsdk 7.0.5
  instead of 6.0.13. The WebAssembly is 684 bytes larger (0.14 %), as fast, and the ESP32's tests give the same results on both builds.
