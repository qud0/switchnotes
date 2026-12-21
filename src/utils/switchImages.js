const MODEL_IMAGES = [
  {
    pattern: /snr[-_\s]?s2989g[-_\s]?8tx/i,
    src: '/images/switches/snr-s2989g-8tx.png'
  },
  {
    pattern: /crs212/i,
    src: '/images/switches/mikrotik-crs212.png'
  },
  {
    pattern: /crs125/i,
    src: '/images/switches/mikrotik-crs125.png'
  },
  {
    pattern: /rb1100|1100ahx4/i,
    src: '/images/switches/mikrotik-rb1100ahx4.png'
  }
];

/**
 * Returns the mini faceplate image URL for a switch, or null if none matches.
 */
export function getSwitchMiniImage(switchItem) {
  if (!switchItem) return null;
  if (typeof switchItem.imageUrl === 'string' && switchItem.imageUrl.trim()) {
    return switchItem.imageUrl.trim();
  }
  const modelText = `${switchItem.vendor || ''} ${switchItem.model || ''}`.trim();
  if (!modelText) return null;
  const match = MODEL_IMAGES.find((entry) => entry.pattern.test(modelText));
  return match ? match.src : null;
}
