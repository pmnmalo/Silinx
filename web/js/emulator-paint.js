// A board's LEDs' look (#405: out of mountEmulator; #8051: the Board Emulator's painting gone with it, its LEDs' look
// Try it's and the processor boards'): an LED's colour and glow at its brightness.

// an LED's colour at brightness v (0..1), its glow its colour fully lit: green, red (data-colour="red": the iCEBreaker's
// LED1 and LEDR_N, #2511) or blue (an RGB LED's blue one, the Zynq boards', #4684)
const LED_COLOURS = {
  green: (v) => [27 + 20 * v, 58 + 197 * v, 35 + 40 * v],
  red: (v) => [58 + 197 * v, 27 + 20 * v, 27 + 20 * v],
  blue: (v) => [27 + 20 * v, 40 + 70 * v, 70 + 185 * v],
};
const rgbOf = (c) => `rgb(${c.map(Math.round).join()})`;
/** An LED's style at brightness v (0..1): its colour (colour: 'green', 'red' or 'blue'; true for red, as before) and
 *  its glow (the board's own, not a theme's: the System Emulator's boards' too, #5212). */
export function ledLook(v, colour = 'green') {
  const rgb = LED_COLOURS[colour === true ? 'red' : colour] || LED_COLOURS.green;
  return { background: rgbOf(rgb(v)), boxShadow: v > 0.05 ? `0 0 ${Math.round(8 * v)}px ${rgbOf(rgb(1))}` : 'none' };
}
