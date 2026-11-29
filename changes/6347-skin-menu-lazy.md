In detail:

- **View ▸ Skin's module out of start-up (#6347):** web/js/menus.js loads web/js/skin-pref.js with an import()
  after start-up instead of a static import. The menus are built when they open, so they show View ▸ Skin once the
  module is there. app.js's static closure has one module fewer, as headroom. test/boot-size.test.js checks that none of the skins'
  modules loads at start-up.
