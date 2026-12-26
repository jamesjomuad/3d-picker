import { normalizeTagColor } from './tag-validation';

function clampUnit(value) {
  'worklet';
  return Math.min(1, Math.max(0, value));
}

export function hexToHsv(color) {
  const normalizedColor = normalizeTagColor(color);
  if (!normalizedColor) throw new Error('A tag color is required.');

  const channels = normalizedColor.slice(1).match(/.{2}/g).map((channel) => parseInt(channel, 16) / 255);
  const [red, green, blue] = channels;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const difference = maximum - minimum;
  let hue = 0;

  if (difference) {
    if (maximum === red) hue = 60 * (((green - blue) / difference) % 6);
    else if (maximum === green) hue = 60 * ((blue - red) / difference + 2);
    else hue = 60 * ((red - green) / difference + 4);
  }

  return {
    hue: hue < 0 ? hue + 360 : hue,
    saturation: maximum === 0 ? 0 : difference / maximum,
    value: maximum,
  };
}

export function hsvToHex(hue, saturation, value) {
  'worklet';
  const normalizedHue = ((hue % 360) + 360) % 360;
  const safeSaturation = clampUnit(saturation);
  const safeValue = clampUnit(value);
  const chroma = safeValue * safeSaturation;
  const segment = normalizedHue / 60;
  const secondary = chroma * (1 - Math.abs((segment % 2) - 1));
  let red = 0;
  let green = 0;
  let blue = 0;

  if (segment < 1) {
    red = chroma;
    green = secondary;
  } else if (segment < 2) {
    red = secondary;
    green = chroma;
  } else if (segment < 3) {
    green = chroma;
    blue = secondary;
  } else if (segment < 4) {
    green = secondary;
    blue = chroma;
  } else if (segment < 5) {
    red = secondary;
    blue = chroma;
  } else {
    red = chroma;
    blue = secondary;
  }

  const offset = safeValue - chroma;
  const redHex = Math.round((red + offset) * 255).toString(16).padStart(2, '0');
  const greenHex = Math.round((green + offset) * 255).toString(16).padStart(2, '0');
  const blueHex = Math.round((blue + offset) * 255).toString(16).padStart(2, '0');
  return `#${redHex}${greenHex}${blueHex}`.toUpperCase();
}

export function hsvFromPlanePoint(x, y, width, height) {
  'worklet';
  if (width <= 0 || height <= 0) return { saturation: 0, value: 1 };
  return {
    saturation: clampUnit(x / width),
    value: 1 - clampUnit(y / height),
  };
}

export function hueFromTrackPoint(x, width) {
  'worklet';
  if (width <= 0) return 0;
  return clampUnit(x / width) * 360;
}
