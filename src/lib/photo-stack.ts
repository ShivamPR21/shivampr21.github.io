export const coverSize = 4;
export const coverRatio = 1.32;

export const slots = [
  { angle: 4, size: .88, x: .08, y: .26 },
  { angle: -13, size: .69, x: -.92, y: -.78 },
  { angle: 11, size: .82, x: .88, y: .86 },
  { angle: 15, size: .67, x: .9, y: -.84 },
  { angle: -6, size: .84, x: -.86, y: -.54 },
  { angle: -10, size: .68, x: -.9, y: .93 },
];

// Fit the rotated paper rectangle, then scatter it within the space left over.
export function placement(index: number, aspect: number, ratio: number) {
  const { angle, size, x, y } = slots[index % slots.length];
  const radians = Math.abs(angle) * Math.PI / 180;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  const edge = .035;
  const height = (1 / aspect + 3 * edge) / (1 + 2 * edge);
  const boundsW = cos + height * sin;
  const boundsH = (sin + height * cos) * ratio;
  const width = size / Math.max(boundsW, boundsH);
  return {
    width: width * 100 + '%',
    left: (50 + x * (1 - width * boundsW) * 50) + '%',
    top: (50 + y * (1 - width * boundsH) * 50) + '%',
    rotate: angle + 'deg',
    'z-index': slots.length - index,
    '--edge': 100 * edge / (1 + 2 * edge) + '%',
  };
}

export type Preview = { src: string; width: number; height: number };

export function pickCover(photos: Preview[], previous: string[]) {
  const pool = [...photos];
  const picked: Preview[] = [];
  while (pool.length && picked.length < coverSize) {
    // Prefer unseen prints. Small albums can reuse photos, but change the top one.
    const fresh = pool.filter(photo => !previous.includes(photo.src));
    const choices = fresh.length ? fresh : pool;
    const candidates = !picked.length && choices.length > 1
      ? choices.filter(photo => photo.src !== previous[0])
      : choices;
    const photo = candidates[Math.floor(Math.random() * candidates.length)];
    picked.push(photo);
    pool.splice(pool.indexOf(photo), 1);
  }
  return picked;
}
