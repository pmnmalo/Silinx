In short:

- **VHDL simulation: a signal assigned twice in one run of a process** (`g <= '0'; if c = '1' then g <= '1'; end if;`) takes only the last value. It took both in turn, so a signal that stayed `'1'`
  had false edges: a counter clocked by one counted too many. The waveforms are the same.

In detail:

- **A VHDL driver's transactions (#11131):** an assignment replaces those its process has given the same elements at its time or later, and with an inertial delay those in its reject window, as the
  standard says: element by element, also a slice's with a variable index, or an assignment with no delay followed by one with a delay. A signal that several processes drive is resolved once a delta.
