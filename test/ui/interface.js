// The interface the UI tests run in (SILINX_UI_INTERFACE): silinx (the default, also when unset; the only one since the
// ISE style one was retired, #6331, the variable kept for another). The ids of before (modern, #2451) and the retired
// interface's (ise, classic) are still accepted, mapped to theirs with a warning, so a command of before does not
// fail. test/ui/harness.js normalises the variable on load.
export const UI_INTERFACES = ['silinx'];
// the ids before #2451 (web/js/silinx.js LEGACY_INTERFACES)
export const LEGACY_UI_INTERFACES = Object.freeze({ modern: 'silinx' });
// the retired interfaces' ids (web/js/silinx.js RETIRED_INTERFACES)
export const RETIRED_UI_INTERFACES = Object.freeze({ ise: 'silinx', classic: 'silinx' });

/** The interface id SILINX_UI_INTERFACE asks for ('' when unset); an old or retired id mapped with a warning, an
 *  unknown one an error. */
export function uiInterface(value, warn = (m) => console.warn(m)) {
  const v = String(value ?? '').trim();
  if (!v || UI_INTERFACES.includes(v)) return v;
  if (Object.hasOwn(LEGACY_UI_INTERFACES, v)) {
    const now = LEGACY_UI_INTERFACES[v];
    warn(`SILINX_UI_INTERFACE=${v} is the id of before #2451: running in '${now}' (write SILINX_UI_INTERFACE=${now})`);
    return now;
  }
  if (Object.hasOwn(RETIRED_UI_INTERFACES, v)) {
    const now = RETIRED_UI_INTERFACES[v];
    warn(`SILINX_UI_INTERFACE=${v}: the ISE style interface is retired (#6331): running in '${now}'`);
    return now;
  }
  throw new Error(`SILINX_UI_INTERFACE=${v}: not an interface (${UI_INTERFACES.join(' or ')})`);
}
