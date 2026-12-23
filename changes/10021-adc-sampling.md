In short:

- **A processor board's bench emulated faster:** a bench with an ESP32, an Arduino or a Pico runs at about the speed it
  had before its circuit's voltages reached the ADC pins.

In detail:

- **A circuit's voltage on an ADC pin read only when it can have changed (#10021):** the circuit's node read the
  voltage of every pin wired to an ADC channel at each update and at each window's end, computing its net's drivers
  each time; a net of digital parts is now read again only once one of its drivers, or a contact, changed. A net
  solved as a circuit (a potentiometer's, a capacitor's), whose voltage moves in time, is read as before. The voltages
  sent, and their times, are the same.
