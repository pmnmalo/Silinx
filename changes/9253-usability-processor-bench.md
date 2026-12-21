In detail:

- **Usability: a processor board's bench, its languages and a random run (#9253, area B):** three new sessions.
  - `test/usability/mcu-bench.test.js`: Settings ▸ Device Languages… set to C++ and CircuitPython, then New Project's
    single devices: an Arduino takes C++, a Pico CircuitPython (its starter code.py), a Nucleo keeps C (a board of C
    alone); set back. An Arduino Uno's new project: Add Bench, an LED and a push button placed and wired to its pins with
    the Wire tool (each part's "joins nothing" warning gone with its first wire), Check Circuit, an Arduino Sketch added
    from its row and typed in the code editor, Build, Try it: the LED lit only while the button is held.
  - `test/usability/mcu-random.test.js`: the blinky-arduino example paused by SW2, then a seeded random sequence of
    switches, button presses and short runs, the shield's LCD and LEDs checked against the program's model after every
    step (a fixed seed and the week's).
  - Every step checks the project's state, the Errors and Warnings tabs and the console's lines, in English and in
    Portuguese.
