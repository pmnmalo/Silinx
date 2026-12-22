In short:

- **The browser edition starts lighter:** the library that lays schematics out (1.6 MB) is no longer in the site's page; it
  is loaded by the first drawing that needs it, offline too.

In detail:

- **The site's page without ELK (#9577):** the published site's page loads ELK from its assets
  (`assets/vendor/elk/<its version>/`, checked by its SHA-256) at the first drawing that needs it. The site's service worker
  downloads it when it is installed and keeps it with the page, so a first drawing can be made offline; an update with the same
  ELK does not download it again. The downloaded Silinx.html, which has no server to ask, keeps it inside.
