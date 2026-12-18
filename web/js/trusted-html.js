// The pages' Trusted Types policy (#6926, server/csp.js TRUSTED_TYPES_POLICY): the HTML the application writes into its
// pages, which test/safe-output.test.js checks to be a constant string, escaped by a helper, or one of the arguments it
// reviews (their project text escaped, #7168). The local server's pages report every other sink (a report-only policy)
// while they move onto it; a browser with no Trusted Types takes the string as it is. Made on its first use: no side
// effect when loaded.

let policy;

/** `html` as the policy's TrustedHTML (the string itself where there is no Trusted Types). */
export function trustedHtml(html) {
  if (policy === undefined) policy = globalThis.trustedTypes?.createPolicy?.('silinx', { createHTML: (s) => s }) ?? null;
  return policy ? policy.createHTML(html) : html;
}
