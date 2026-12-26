NOTICE — Nossa Fazenda 💛
=========================

This project ("Nossa Fazenda", https://github.com/littlefarm7/nossa-fazenda) is a
modified version of "Stardew Planner v2" (https://github.com/hpeinar/stardewplanner)
by Henrik Peinar, licensed under the Apache License, Version 2.0.

Original work
-------------
  Stardew Planner v2 — Copyright Henrik Peinar and contributors.
  Licensed under the Apache License, Version 2.0 (see LICENSE.md).
  Source: https://github.com/hpeinar/stardewplanner

Files derived from the original project
---------------------------------------
  - css/style.css (asset paths adapted; planner base styles)
  - js/engine/board.js, js/engine/brush.js, js/engine/building.js (adapted)
  - js/data/sprites.js, js/data/layouts.js, js/data/layer-information/* (planner data)
  - img/** (planner sprites, tiles and map backgrounds, as published in the original repository)
  - vendor/jquery.min.js, vendor/snap.svg-min.js, vendor/snap.svg.js
  - parts of the UI markup in index.html (menus and tool labels, translated to pt-BR)
  - js/app.js is based on the original public/js/main.js and was largely rewritten.

Modifications made in this version (2026)
-----------------------------------------
  - Portuguese (pt-BR) interface, dedicated theme ("Nossa Fazenda") and personalized
    love declaration for Myrella ("Momolada <3").
  - Asset URLs resolved relative to the page so the planner runs as a static site
    on GitHub Pages under any sub-path (no Node backend needed).
  - "Nosso cantinho" panel with names, shared goals checklist and notes.
  - Real-time shared rooms via the public HiveMQ MQTT broker, with retained room
    state, presence, "oi/beijinho" events and three-way merge of concurrent edits
    (js/sync.js).
  - Undo/redo history, automatic local saving, room cache, JSON backup export/import.
  - Flower-heart stamp tool.
  - Stardew-Valley-style chat (T/Enter to open, Enter to send, Esc to close,
    /emote, /ajuda, /limpar, emote picker, emote bubbles, pixel font VT323,
    fading history, scroll with PageUp/PageDown, unread dot, chat history
    persisted in the shared LWW state — last 60 messages).
  - Complete building sprites: the cropped v2 building images were replaced by
    full sprites from stardewplanner.com (barn, coop, silo, mill, stable, fish
    pond, obelisks, cabins, shipping bin, junimo hut, shed, well...). Building
    drawing now supports an art offset relative to its footprint, and buildings
    are depth-sorted by footprint base. Added new buildings: big/deluxe coop,
    deluxe barn, big shed, pet bowls (3), beach/neighbor/rustic cabins, trailer.
  - LWW per-item state with stamps and tombstones (comutative merge) replacing
    the first three-way merge; offline edits and concurrent edits now converge
    without losing items.
  - Optional MIT-licensed VT323 pixel font (fonts/vt323-latin.woff2, OFL).
  - Settings modal (inspired by stardewplanner.com): farm (layout) select,
    greenhouse broken/fixed, season (spring/summer/fall/winter for the standard
    farm, using seasonal composite backgrounds from stardewplanner.com saved in
    img/layouts/seasons/), collision on/off, effect highlights (sprinklers,
    scarecrows, bee houses, junimo huts), grid, chat sounds, zoom 50%-150%
    (CSS transform on #editor with zoom-aware coordinate conversion and
    tooltips), restore defaults.
  - Saves modal (inspired by stardewplanner.com): four local save slots
    (save/overwrite/load/delete), plus PNG image, export plan (.json) and
    import plan actions.
  - "Zerar cache" button (download menu + drawer): clears all nossaFazenda.*
    localStorage keys, session client id, Cache Storage and IndexedDB entries,
    leaves the shared room and reloads fresh (without ?p=), without triggering
    a last-moment save.
  - Eraser fixes: tile erasing was blocked by the unknown-tile guard; erasing
    now supports single clicks and drags, erasing buildings, keyboard E toggle,
    and clear() tolerates null cells left by the eraser.
  - PNG map export kept client-side; server-side render (upload.farm), save-file
    import, ads, analytics and external CDNs were removed.
  - Engine fixes: stable building IDs, preserved restrictions, stale async
    restriction-layer guard, input-focus guard for keyboard shortcuts, unknown
    sprite handling, old board listener cleanup.

Additional third-party components
---------------------------------
  - Foundation 5.5.3 (MIT) — vendor/foundation.min.css, vendor/foundation.min.js, vendor/modernizr.min.js
  - Font Awesome 4.7.0 (MIT) — vendor/font-awesome.min.css, fonts/fontawesome-webfont.*
  - MQTT.js 5.x (MIT) — vendor/mqtt.min.js
  - qrcode-generator 1.4.4 (MIT) — vendor/qrcode.js, vendor/qrcode_UTF8.js
  - jQuery and Snap.svg (MIT / Apache-2.0) — already part of the original project

Stardew Valley
--------------
Stardew Valley and its artwork are the property of ConcernedApe. This is an
unofficial, non-commercial fan project made for personal use. All game-related
credits belong to their respective authors.
