In short:

- **The documentation in English only:** the user's guide and the README are in English; the interface stays in
  English and Portuguese. The Portuguese guide's old addresses on the site open the English pages.

In detail:

- **The Portuguese guide retired (#6132, part of #6131):** `docs/user/pt`, `README.pt.md`, `docs/COMECAR.md` and the
  Portuguese screenshots (`*-pt.webp`, their shots' `pt`) removed; the site's guide built from `docs/user/en` alone
  (`scripts/build-docs-site.mjs`), each page of `docs/pt/` a redirect to its English page; the English pages no longer
  link a Portuguese twin; the console's *Help: The Board on Windows* opens the English page in either language
  (`WINUSB_GUIDE`); the tests that pinned the Portuguese pages' text check that the guide is English only.
