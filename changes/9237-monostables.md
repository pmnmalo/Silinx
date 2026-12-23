In short:

- **Monostables in circuits, their pulse from the resistor and the capacitor you wire:** the 74121, 74122, 74123, 74221,
  74HC123, 74AHCT123, 4098, 4528 and 4538.

In detail:

- **The monostables (#9237):** the 74121 and 74221 (not retriggerable), the 74122, 74123, 74HC123, 74AHCT123, 4098, 4528 and
  4538 (retriggerable) behave in Try it, in Simulate and in the circuit's HDL, in VHDL and in Verilog. Each pulse lasts what
  the circuit's own resistor and capacitor give by the chip's data sheet's formula, which its Part info says with the values
  it takes; a potentiometer turned while the circuit runs changes the next pulse, and one turned outside those values and
  back leaves no pulse without an end. A resistor or a capacitor missing, or
  outside those values, is said by Check Circuit, and the outputs read X. In a device, which has neither, the pulse never
  starts: Check Circuit says it; Convert to Schematic refuses a circuit whose logic reads one.
- **KiCad's 74LS121, 74LS122, 74LS123, 74LS221, 74HC123, 74HCT123, 74AHCT123, 4098, 4528, 4538, 14528 and 14538 behave (#9237)**
  as them; only their oscillators, the 4047 and the 74LS629, and the 4046, a phase-locked loop, stay drawn only.
