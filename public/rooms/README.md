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

## Study

Approved swipe-to-look panorama, 3072×1024, no people and no UI. No body is painted.

- `study.jpg` — source JPEG
- `study.webp` — high-quality WebP copy of the same image
- `study-hotspots.json` — hotspot boxes and tap points

The current Study room view still loads `public/The Study (Crime Scene).jpg` through `room_study` in `game/media.js`. Leave that older file in place. Point the landscape Study view at `rooms/study.jpg` or `rooms/study.webp` when wiring the new art.

Shared layout notes for this 3072×1024 panorama:

- Figure floor zone: x 1024–2048, y 512–1024
- Keep x 2780–3072 free for the landscape room buttons

### Study hotspots

Pixel boxes on the 3072×1024 image, origin top-left, as `x1,y1,x2,y2` and tap `x,y`:

- `go_hall` ("Return to Grand Hall"): 1091,152,1316,785 tap 1204,470
- `examine_body` ("Examine the body"): 1905,498,2415,1016 tap 2045,760. Chair and desk front; no body is painted.
- `examine_desk` ("Search the desk"): 2432,600,2738,1010 tap 2585,820
- `examine_books` ("Examine the bookshelf"): 652,20,962,812 tap 810,420
- `examine_fireplace` ("Examine the fireplace"): 0,150,648,968 tap 340,700

## Kitchen

Approved swipe-to-look panorama, 3072×1024, no people and no UI.

- `kitchen.jpg` — source JPEG
- `kitchen.webp` — high-quality WebP copy of the same image
- `kitchen-hotspots.json` — hotspot boxes and tap points

The current Kitchen room view still loads `public/Kitchen (Poison Narrative Friendly).jpg` through `room_kitchen` in `game/media.js`. Leave that older file in place. Point the landscape Kitchen view at `rooms/kitchen.jpg` or `rooms/kitchen.webp` when wiring the new art.

Shared layout notes for this 3072×1024 panorama:

- Figure floor zone: x 1024–2048, y 512–1024
- Keep x 2780–3072 free for the landscape room buttons

### Kitchen hotspots

Pixel boxes on the 3072×1024 image, origin top-left, as `x1,y1,x2,y2` and tap `x,y`:

- `go_hall` ("Return to Grand Hall"): 282,92,548,862 tap 415,500
- `examine_cabinet` ("Search the cabinets"): 762,42,1004,826 tap 885,430
- `go_servants` ("Go to Servants' Quarters"): 2056,66,2316,826 tap 2186,470
- `examine_kettle` ("Examine the kettle"): 2478,446,2632,592 tap 2556,530

## Study and Kitchen panoramas (wired)
`study.webp/jpg` and `kitchen.webp/jpg` are listed in `ROOM_ART` (game/media.js). Their hotspot boxes come from
`study-hotspots.json` / `kitchen-hotspots.json`, converted to percent in `PANORAMA_HOTSPOTS` (game/hotspots.js);
figures stand at the centre of the figure floor. Remove a room's `ROOM_ART` entry and the old 4:3 picture and
its older hotspot layout (`LEGACY_HOTSPOTS`) are used again.

## Garden

Approved swipe-to-look panorama, 3072×1024, no people and no UI.

- `garden.jpg` — source JPEG
- `garden.webp` — high-quality WebP copy of the same image
- `garden-hotspots.json` — hotspot boxes and tap points

The current Garden room view still loads `public/Garden_Tool Shed (Blunt Force Narrative).jpg` through `room_garden` in `game/media.js`. That same file is also used by `room_gardenShed`. Leave the older file in place. Point the landscape Garden view at `rooms/garden.jpg` or `rooms/garden.webp` when wiring the new art.

`game/scenes.js` currently gives the Garden only two actions: `go_hall` and `go_gardenShed`. The fountain, flower beds, and bench boxes are optional new examine actions. They are not in the game until those actions are added.

Shared layout notes for this 3072×1024 panorama:

- Figure floor zone: x 1024–2048, y 512–1024, the paving in front of the fountain
- x 2780–3072 holds only hedges. Keep that strip free for the landscape room buttons.

### Garden hotspots

Pixel boxes on the 3072×1024 image, origin top-left, as `x1,y1,x2,y2`:

- `go_hall` (manor garden door, "Return to Grand Hall"): 800,350,940,575
- `examine_flower_beds` (optional new examine action): 470,520,900,820
- `examine_bench` (optional new examine action): 1120,520,1330,650
- `examine_fountain` (optional new examine action): 1465,385,1775,715
- `go_gardenShed` (shed door, "Go to Garden Shed"): 2035,355,2330,650

## Garden panorama (wired)
`garden.webp/jpg` + `garden-hotspots.json`: hotspots converted in `PANORAMA_HOTSPOTS.garden` (go_hall, go_gardenShed and the
flavour examines for the flower beds, bench and fountain). Figures stand on the paving in front of the fountain.

## Servants' Quarters

Approved swipe-to-look panorama, 3072×1024, no people and no UI.

- `servants.jpg` — source JPEG
- `servants.webp` — high-quality WebP copy of the same image
- `servants-hotspots.json` — hotspot boxes and tap points

The current Servants' Quarters room view still loads `public/servants quarters.jpg` through `room_servants` in `game/media.js`. Leave that older file in place. Point the landscape Servants' Quarters view at `rooms/servants.jpg` or `rooms/servants.webp` when wiring the new art.

Shared layout notes for this 3072×1024 panorama:

- Figure floor zone: x 1024–2048, y 512–1024
- Keep x 2780–3072 free for the landscape room buttons

### Servants' Quarters hotspots

Pixel boxes on the 3072×1024 image, origin top-left, as `x1,y1,x2,y2` and tap `x,y`:

- `go_kitchen` ("Return to Kitchen"): 786,246,972,908 tap 878,560
- `examine_chest` ("Examine the chest of drawers"): 318,568,752,996 tap 530,760
- `examine_window` ("Look out the window"): 1406,186,1594,444 tap 1500,320

## Servants' Quarters panorama (wired)
`servants.webp/jpg` + `servants-hotspots.json` -> `PANORAMA_HOTSPOTS.servants` (go_kitchen, examine_chest, examine_window).
The narrow bed has no box in the JSON, so it stays a plain button. Figures stand on the central floorboards.

## Medical Room

Approved swipe-to-look panorama, 3072×1024, no people and no UI.

- `medicalRoom.jpg` — source JPEG
- `medicalRoom.webp` — high-quality WebP copy of the same image
- `medicalRoom-hotspots.json` — hotspot boxes and tap points

The current Medical Room view still loads `public/Medical Room (Doctor Narrative).jpg` through `room_medicalRoom` in `game/media.js`. Leave that older file in place. Point the landscape Medical Room view at `rooms/medicalRoom.jpg` or `rooms/medicalRoom.webp` when wiring the new art.

Shared layout notes for this 3072×1024 panorama:

- Figure floor zone: x 1024–2048, y 512–1024
- Keep x 2780–3072 free for the landscape room buttons

### Medical Room hotspots

Pixel boxes on the 3072×1024 image, origin top-left, as `x1,y1,x2,y2` and tap `x,y`:

- `go_corridor` ("Return to Corridor"): 575,140,750,770 tap 660,460
- `examine_medical_supplies` ("Examine medical supplies", glass cabinet on the back wall): 1630,265,1965,740 tap 1800,470
- `examine_medical_bag` ("Examine the medical bag", table on the right): 2405,605,2590,735 tap 2495,670

## Upstairs Corridor

Approved swipe-to-look panorama, 3072×1024, no people and no UI.

- `corridor.jpg` — source JPEG
- `corridor.webp` — high-quality WebP copy of the same image
- `corridor-hotspots.json` — hotspot boxes and tap points

The current Upstairs Corridor view still loads `public/upstairs corridor.jpg` through `room_corridor` in `game/media.js`. Leave that older file in place. Point the landscape corridor view at `rooms/corridor.jpg` or `rooms/corridor.webp` when wiring the new art.

Shared layout notes for this 3072×1024 panorama:

- Figure floor zone: x 1024–2048, y 512–1024
- Keep x 2780–3072 free for the landscape room buttons

### Upstairs Corridor hotspots

Pixel boxes on the 3072×1024 image, origin top-left, as `x1,y1,x2,y2` and tap `x,y`:

- `go_hall` ("Return to Grand Hall", staircase): 0,70,1000,1024 tap 430,620
- `go_eleanor_room` ("Go to Eleanor's Room"): 1025,185,1245,700 tap 1155,430
- `go_marcus_room` ("Go to Victor's Room"): 1710,195,1885,690 tap 1798,450
- `go_medical_room` ("Go to Medical Room"): 2135,110,2385,775 tap 2260,450

## Eleanor's Bedroom

Approved swipe-to-look panorama, 3072×1024, no people and no UI.

- `eleanorRoom.jpg` — source JPEG
- `eleanorRoom.webp` — high-quality WebP copy of the same image
- `eleanorRoom-hotspots.json` — hotspot boxes and tap points

The current Eleanor's Bedroom view still loads `public/Eleanors_room.jpg` through `room_eleanorRoom` in `game/media.js`. Leave that older file in place. Point the landscape Eleanor's Bedroom view at `rooms/eleanorRoom.jpg` or `rooms/eleanorRoom.webp` when wiring the new art.

Shared layout notes for this 3072×1024 panorama:

- Figure floor zone: x 1024–2048, y 512–1024
- Keep x 2780–3072 free for the landscape room buttons

### Eleanor's Bedroom hotspots

Pixel boxes on the 3072×1024 image, origin top-left, as `x1,y1,x2,y2` and tap `x,y`:

- `go_corridor` ("Return to Corridor"): 640,130,910,770 tap 775,470
- `examine_vanity` ("Examine the vanity"): 1690,300,2160,880 tap 1920,560
- `examine_letter` ("Read the letter"): 1455,400,1605,510 tap 1528,500

## Medical Room, Corridor and Eleanor's Room panoramas (wired)
`medicalRoom`, `corridor` and `eleanorRoom` use `<id>.webp/jpg` and `<id>-hotspots.json`, converted in
`PANORAMA_HOTSPOTS` (game/hotspots.js). Figures stand on the central floor. In Eleanor's room the letter's tap
target is pillow-sized (300x240 px of the 3072x1024 image, centred on 1528,500) because the hidden letter is small.

## Victor's Room

Approved swipe-to-look panorama, 3072×1024, no people and no UI.

- `marcusRoom.jpg` — source JPEG
- `marcusRoom.webp` — high-quality WebP copy of the same image
- `marcusRoom-hotspots.json` — hotspot boxes and tap points

The current Victor's Room view still loads `public/victors room.jpg` through `room_marcusRoom` in `game/media.js`. Leave that older file in place. Point the landscape Victor's Room view at `rooms/marcusRoom.jpg` or `rooms/marcusRoom.webp` when wiring the new art.

Shared layout notes for this 3072×1024 panorama:

- Figure floor zone: x 1024–2048, y 512–1024
- Keep x 2780–3072 free for the landscape room buttons

### Victor's Room hotspots

Pixel boxes on the 3072×1024 image, origin top-left, as `x1,y1,x2,y2` and tap `x,y`:

- `go_corridor` ("Return to Corridor"): 330,145,575,790 tap 450,480
- `examine_papers` ("Examine the business papers"): 2205,623,2589,716 tap 2371,684
- `examine_briefcase` ("Search the briefcase"): 2218,517,2403,663 tap 2334,583

## Victor's room (wired) — all ten rooms now have panoramas
`marcusRoom` uses `marcusRoom.webp/jpg` and `marcusRoom-hotspots.json` (PANORAMA_HOTSPOTS). Figures stand on the central
floorboards (x 50%), clear of the briefcase on the right. The old 4:3 pictures remain only as the last-resort
background and for the portrait layout/title screen; the 4:3 hotspot layouts and the stopgap floor band were removed.
