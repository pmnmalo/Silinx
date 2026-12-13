In short:

- **Identify in the browser edition:** the boards this browser may use over WebUSB are listed (Add a Board… gives it
  another); an FPGA board signals with the identifying design built in the browser, an STM32 board blinks its LED through
  its ST-Link; the board chosen is kept in this browser, and Program takes it without the browser's chooser.

In detail:

- **Identify, the browser edition (#8232):** `web/js/api-local-identify.js` (the candidates among `navigator.usb`'s
  granted devices, the FPGA's identifying design built by the Silinx toolchain in the browser once a session and loaded
  over the board's USB, an STM32's LED blinked through its ST-Link: `core/identify-mcu.js` `stm32IdentifyOps`, shared with
  OpenOCD's script); the dialog's Add a Board…, the board part's Identify… in the browser edition; the browser's Program of
  an FPGA device and of an STM32 board takes the stored board's USB device (`api.program`'s `serial`, `usbPick`); an
  Arduino's refused in the browser (Web Serial gives no serial number). `core/identify-design.js` `identifyProject`, the
  identifying project the local server and the browser build.
