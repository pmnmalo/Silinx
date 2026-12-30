In detail:

- **In Portuguese, the synthesis's error of a VHDL slice against its vector's direction is in Portuguese (#11745):** `a síntese falhou: fatia 0 to 3 de 'v' no sentido contrário ao seu (7 downto 0)`; it was in English, although Check Syntax and the simulation had its Portuguese. A value with no name is `o valor` or `o resultado` in all of them. The test reads the texts that a refusal keeps in a variable from where they are written. Test: i18n-synth.
