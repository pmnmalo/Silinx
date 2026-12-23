In short:

- **Arduino programs emulated faster:** an Uno's or a Nano's own program runs about four times faster on the bench, at
  the speed it had before its sleep modes were modelled.

In detail:

- **The emulated ATmega328P's CPU kept fast (#10039):** a write to ADCSRA or EECR gave the CPU object a method of its own
  and deleted it, which left the object in V8's slow properties for the rest of the run, every sketch's since Arduino's
  core sets up the ADC at its start. The method is put back instead; what the program does, and when, is the same.
