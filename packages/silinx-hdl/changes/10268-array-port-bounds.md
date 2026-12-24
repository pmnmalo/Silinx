In detail:

- **An array port with bounds of its own (#10268)** has its actual's elements, left to right, whatever the bounds and the direction, simulated and
  synthesized, as XST reads them. An inout port against its actual's direction is an error. An alias of an array of vectors has bounds of its own in its object's
  direction.
