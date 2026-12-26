# Art kit — direction B, "Auntie's Tablecloth"

Chosen on 8 Dec 2026 (PRD v0.4+, §9.12 and §17). Kilim rugs, lace doilies, çini blue, tulip tea glasses; Guests have friendly, expressive faces; items are side-view icons so they read at a glance.

These are the source drawings from the visual-direction mockups. Use them as Phaser textures (load the SVG files) or redraw them with Graphics, keeping the shapes and colours. Rendering stays state-driven (PRD §12.2): art only changes drawing code and assets, never rules.

## Files

| File | Size (viewBox) | Use |
|---|---|---|
| `auntie.svg` | 150 × 190 | Front-view Auntie: role card, results screen, itch page. Not drawn in the top-down map. |
| `guest.svg` | 150 × 190 | Front-view Guest: role card, results, itch page. The jumper (`#knitB` pattern, olive) becomes the player's colour. |
| `coat.svg` | 40 × 40 | Coat on a hanger. Fill `#E8A33D` = the owner's player colour. |
| `shoes.svg` | 40 × 40 | A pair of trainers, side view. Front shoe `#E8A33D` = owner colour; back shoe is a darker shade of it (`#C98A2E` here). |
| `plate.svg` | 40 × 40 | Plate with a lace rim (plate offers). |
| `eye.svg` | 40 × 40 | A wide-open eye with a çini iris: the Host's Stare (R) button and legend icon. |
| `watermelon.svg` | 40 × 40 | A watermelon slice (Day 7, drawn for this game): the Host's Watermelon (F) button, the slice owed in the Guest HUD, the tray. |
| `tea-glass.svg` | 40 × 40 | Tulip tea glass on a çini saucer, with steam: the tea / door-lock icon and the Q ability. |
| `kilim-tile.svg` | 26 × 26 | Repeating kilim pattern for rugs. |
| `floor-tile.svg` | 30 × 30 | Repeating floor tile (living room / hall). Give each room its own floor tone. |
| `doily.svg` | 40 × 40 | Lace doily for tables, sofa arms, the coat rack. |
| `scene-living-room-mockup.svg` | 430 × 300 | Reference only: how a room, the tokens, a plate offer and a bubble look together. |

## Palette

| Name | Hex | Role |
|---|---|---|
| Çini blue | `#1F5AA6` | UI frames, plate rims, saucers, the front door |
| Kilim red | `#A8323E` | The Auntie, headings, kilim rugs |
| Saffron | `#E8A33D` | Accents, kilim motifs (and the placeholder player colour in the icons) |
| Olive | `#6B7F3A` | Sofa, plants, sarma |
| Lace | `#FFFDF8` | Doilies, bubbles, panels |
| Walnut | `#5A3A22` | Outlines (2–2.5 px at icon size), wooden furniture |
| Linen | `#EFE6D6` | Page background |

## Type

- Titles and speech bubbles: **Gluten** (Google Fonts, 600/800).
- Everything else: **Nunito** (400/700).
- Both are SIL Open Font License — list them on the credits screen.

## Rules of thumb

- Busy patterns (kilim, tiles) only on floors and furniture, never behind characters or text.
- Top-down tokens keep the player colour and initial (FR-28, accessibility); the Auntie's token is kilim red with a lace headscarf ring.
- Outlines walnut, never pure black.
- Keep player colours distinct from the room palette; the colour-blind-safe player colours stay as they are.
