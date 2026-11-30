In short:

- **The code editor for every reader and screen:** a screen reader names the editor by its file and its language, a
  tablet's finger gets taller lines, and a very large file (over 1 MB) opens quickly with no colours.

In detail:

- **The text editor's highlighting colours, its name, its touch, a large file (#6543):** the highlighting's colours are
  the theme's variables (`--tok-keyword`… in `web/css/theme.css`, the dark theme's in `silinx.css`), the same colours
  as before, in one place; not a skin's (a skin is the window's frame's look, never a document's, #6347). The editor's
  text has an `aria-label` (its file, its language in the interface's language); on a coarse pointer (a touch screen)
  its lines and its gutters' markers are taller; a file over 1 MB has no highlighting. `test/ui/editor-a11y.test.js`
  (a tablet too, Portuguese).
