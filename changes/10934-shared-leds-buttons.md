In short:

- **More examples complete on the iCEBreaker and the OrangeCrab:** uart on the iCEBreaker, traffic and isqrt on the OrangeCrab, gates on the
  OrangeCrab + VGA: their LEDs or switches are on header pins that the design leaves free.

In detail:

- **LEDs, buttons, switches and a serial port on pins another part has, while the design leaves them free (part of #10934):** the iCEBreaker's LEDs 5 to 7
  on the pins of its switches 1 to 3; the OrangeCrab's serial port, buttons 2 and 3, LEDs 3 to 7 and switches 4 to 7 on the Feather header, and the OrangeCrab + VGA's
  switches 1 to 3. By #10932's rule: listed with their condition, given last, whole or not at all, a design with two on a pin an error that names them, now
  by its own ports where a pin has more than two parts. A project made before stays as it was. The pins by the makers' documents, not tried on a board.
