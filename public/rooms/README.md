# Room backgrounds

Landscape room art lives here. Each room has ONE slot, listed in `ROOM_ART` in `game/media.js`:

```js
grandHall: { webp: '/rooms/grandHall.webp', jpg: '/rooms/grandHall.jpg' },
study: null,        // no landscape art yet: the older room picture is used
gardenShed: null,   // own slot; reuses the Garden picture until its art exists
```

To swap or add a room's background, drop `public/rooms/<roomId>.webp` (and a `.jpg` fallback) here and
replace that room's `null` with the two paths. Landscape tries the webp, then the jpg, then the older
picture. The portrait / legacy layout and the title screen keep using the older pictures.
Room ids: grandHall, study, kitchen, servants, corridor, eleanorRoom, marcusRoom, garden, gardenShed, medicalRoom.
Hotspot and figure positions are percentages of the image, set per room in `game/hotspots.js`
(`ROOM_HOTSPOTS`, `ROOM_FIGURES`); re-place them when new art lands.

## Grand Hall

Approved swipe-to-look panorama, 3072×1024, no people and no UI.

- `grandHall.jpg` — source JPEG
- `grandHall.webp` — high-quality WebP copy of the same image

The older `public/Grand Hall (Opening Scene).jpg` (still `room_grandHall` in `game/media.js`) is kept for
the title screen, the gym and the portrait layout.

The family portrait examination image is a separate file, `public/family portrait.jpg`. Do not replace that.

### Family portrait hotspot

Pixel box on the 3072×1024 image, origin top-left: x 358–723, y 198–684, i.e. centre 17.59% across,
43.07% down. This is the `examine_portrait` action ("Examine the family portrait"). Figures in the Hall
stand on the floor, which starts at about y 82% (feet at y 85%).

## Garden Shed

Approved swipe-to-look panorama, 3072×1024, no people and no UI.

- `gardenShed.jpg` — source JPEG
- `gardenShed.webp` — high-quality WebP copy of the same image

The landscape Garden Shed view loads this file (`ROOM_ART.gardenShed`); the portrait layout and the Garden keep the older `Garden_Tool Shed (Blunt Force Narrative).jpg`. A v2 with the same framing can replace these files without code changes.

### Shed hotspots

Pixel positions on the 3072×1024 image, origin top-left:

- Gardening tools, existing examine action `examine_tools` (possible weapon spot): x 750–1240, tap point about x 990, y 370. As percentages: x 24.41–40.36%, tap about 32.23% across and 36.13% down.
- Door, existing navigate action `go_garden` ("Return to Garden"): x 2250–2620, tap point about x 2400, y 490. As percentages: x 73.24–85.29%, tap about 78.13% across and 47.85% down. This door sits slightly off-screen to the right in the centred start view.
