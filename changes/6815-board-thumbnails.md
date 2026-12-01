In short:
- The Parts panel's board thumbnails show each board's drawing again (the FPGA boards' were their outline only), and so do their cards.

In detail:
- The Circuit editor's Parts panel ▸ Boards: a board's thumbnail drawn before its drawing had loaded (the FPGA boards', loaded when first drawn, #6433) is no longer kept as its outline: its row's thumbnail is drawn again once the drawing has loaded, the panel's rows kept (#6526) (web/js/circuit-parts-panel.js, web/js/circuit-draw-board.js boardArtLoaded, onBoardArt), so every board part, the + VGA ones too, shows its drawing, and its card the drawing enlarged (#6815).
