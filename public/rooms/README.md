# Room backgrounds

Landscape room art lives here. Game code does not load these files yet.

## Grand Hall

Approved swipe-to-look panorama, 3072×1024, no people and no UI.

- `grandHall.jpg` — source JPEG
- `grandHall.webp` — high-quality WebP copy of the same image

The current Grand Hall room view still loads `public/Grand Hall (Opening Scene).jpg` through `room_grandHall` in `game/media.js`. That older file is also the title-screen backdrop, so it was left in place. Point the landscape room view at `rooms/grandHall.jpg` or `rooms/grandHall.webp` when wiring the new art.

The family portrait examination image is a separate file, `public/family portrait.jpg`. Do not replace that.

### Family portrait hotspot

Pixel box on the 3072×1024 image, origin top-left, inclusive edges as given:

- x: 358–723
- y: 198–684

Same box as percentages of image width and height, for hotspot placement on the pan world:

- x: 11.65%
- y: 19.34%
- width: 11.88%
- height: 47.46%
- center: 17.59% across, 43.07% down

This box is the existing examine action `examine_portrait` ("Examine the family portrait").
