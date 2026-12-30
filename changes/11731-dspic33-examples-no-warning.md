In detail:

- **The dsPIC33's examples with Microchip's XC16 (#11731):** `lcd_digits` sends a number's digits without a local array, whose address
  Microchip's XC16 warns of on this chip; the five examples build with no warning there too, and show the same.
