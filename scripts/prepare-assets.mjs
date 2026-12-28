import fs from 'node:fs';
import path from 'node:path';

const map = [
  ['assets-b64/mystery_background_music.mp3.b64', 'public/mystery_background_music.mp3'],
  ['assets-b64/grand_hall.jpg.b64', 'public/Grand Hall (Opening Scene).jpg'],
  ['assets-b64/the_study.jpg.b64', 'public/The Study (Crime Scene).jpg'],
  ['assets-b64/eleanors_room.jpg.b64', 'public/Eleanors_room.jpg'],
  ['assets-b64/kitchen.jpg.b64', 'public/Kitchen (Poison Narrative Friendly).jpg'],
];

for (const [src, dst] of map) {
  const srcPath = path.resolve(src);
  if (!fs.existsSync(srcPath)) continue;
  const b64 = fs.readFileSync(srcPath, 'utf8').trim();
  fs.mkdirSync(path.dirname(path.resolve(dst)), { recursive: true });
  fs.writeFileSync(path.resolve(dst), Buffer.from(b64, 'base64'));
}
console.log('Prepared optimized Blackthorn assets.');
