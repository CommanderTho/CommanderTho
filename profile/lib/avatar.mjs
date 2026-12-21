/**
 * Avatar -> 40x40 grid of accent shades.
 * sharp does the crop, resize to 40x40 and raw RGBA read. A flood fill from the
 * edges labels the plain background as empty squares; the remaining pixels are
 * quantised into seven accent shades. Light mode maps darker pixels to deeper
 * shades, dark mode flips that brightness ramp so the face stays readable.
 */
import sharp from 'sharp';

const GRID = 40;

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function floodBackground(luminance) {
  const background = new Uint8Array(GRID * GRID);
  const queue = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= GRID || y >= GRID) return;
    const i = y * GRID + x;
    if (background[i]) return;
    if (luminance[i] < 222) return;
    background[i] = 1;
    queue.push(i);
  };
  for (let x = 0; x < GRID; x += 1) {
    push(x, 0);
    push(x, GRID - 1);
  }
  for (let y = 0; y < GRID; y += 1) {
    push(0, y);
    push(GRID - 1, y);
  }
  for (let head = 0; head < queue.length; head += 1) {
    const i = queue[head];
    const x = i % GRID;
    const y = Math.floor(i / GRID);
    push(x - 1, y);
    push(x + 1, y);
    push(x, y - 1);
    push(x, y + 1);
  }
  return background;
}

export async function readAvatarGrid(root, avatarConfig) {
  const sourcePath = `${root}/${avatarConfig.path}`;
  const metadata = await sharp(sourcePath).metadata();
  const width = metadata.autoOrient?.width ?? metadata.width;
  const height = metadata.autoOrient?.height ?? metadata.height;
  if (!width || !height) throw new Error(`Could not read avatar dimensions from ${avatarConfig.path}`);

  const shortSide = Math.min(width, height);
  const zoom = clamp(Number(avatarConfig.zoom) || 0.7, 0.2, 1);
  const cropSize = Math.max(8, Math.round(shortSide * zoom));
  const focusX = clamp(Number(avatarConfig.focusX) || 0.5, 0, 1);
  const focusY = clamp(Number(avatarConfig.focusY) || 0.5, 0, 1);
  const left = clamp(Math.round(width * focusX - cropSize / 2), 0, Math.max(0, width - cropSize));
  const top = clamp(Math.round(height * focusY - cropSize / 2), 0, Math.max(0, height - cropSize));

  const { data, info } = await sharp(sourcePath)
    .autoOrient()
    .extract({ left, top, width: cropSize, height: cropSize })
    .resize(GRID, GRID, { fit: 'fill', kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (info.channels !== 3) throw new Error(`Unexpected avatar channel count: ${info.channels}`);

  const luminance = new Float32Array(GRID * GRID);
  for (let i = 0; i < GRID * GRID; i += 1) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    luminance[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  const background = floodBackground(luminance);
  const cells = [];
  for (let y = 0; y < GRID; y += 1) {
    for (let x = 0; x < GRID; x += 1) {
      const i = y * GRID + x;
      if (background[i]) {
        cells.push({ x, y, shade: -1 });
        continue;
      }
      // Darkness 0 (white interior) .. 1 (ink). Light contrast expansion keeps glasses and outlines crisp.
      let darkness = 1 - luminance[i] / 255;
      darkness = clamp((darkness - 0.06) * 1.22, 0, 1);
      const shade = clamp(Math.floor(darkness * 7 + 0.15), 0, 6);
      cells.push({ x, y, shade });
    }
  }

  const usedShades = new Set(cells.filter((c) => c.shade >= 0).map((c) => c.shade));
  return {
    grid: GRID,
    cells,
    crop: { left, top, size: cropSize, sourceWidth: width, sourceHeight: height },
    usedShades: [...usedShades].sort(),
  };
}

export { GRID as AVATAR_GRID };
