In detail:
- The UI test of the Parts panel's Chips group follows #7716's rule (#7825): the bench and its circuits (a circuit at the root, in src/ or in the Library) list the Chips and the Boards, and a device's own circuit lists neither. It had still expected #7680's rule, the bench's alone, and had failed on main since #7716.
