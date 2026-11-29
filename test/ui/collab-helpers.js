// The live collaboration's UI tests' helpers (#6284).

/** Wait until the page's active document is bound to the live-shared project (a text editor's or a drawing's
 *  liveBound: what it changes is shared from now on, #5790, #6284), rather than for a time its track may take longer
 *  than. */
export function waitBound(page, what = 'the active document bound, live', opts = {}) {
  return page.waitFor(() => !!window.Silinx?.active?.liveBound, [], { what, timeout: 15000, ...opts });
}
