In detail:

- **The ISE style interface's style sheets removed (#6333):** after its retirement (#6331), `web/css/ise-dark.css` (its
  dark theme, #2676) and its link in `web/index.html` are gone, and so are the rules only it used: the side panel's
  compact tabs and the narrow screen's drawer of `app.css` (`html:not([data-ui="silinx"])`), its trees' selected
  twisty, and SSim's window on a phone without the layout by tasks (`phone.css`). The base style sheets (`theme.css`,
  `app.css`, the editors') stay the shared layer the Silinx interface's `silinx.css` goes over, and `silinx.css` still
  hides the Silinx interface's own parts in another interface. Tests: silinx (no rule for the retired interface but
  that one), side-pages-spacing.
