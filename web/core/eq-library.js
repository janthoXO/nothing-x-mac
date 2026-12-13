const BANDS = ['bass', 'mid', 'treble'];
export const validGains = (gains) => BANDS.every((band) =>
  Number.isFinite(gains?.[band]) && gains[band] >= -6 && gains[band] <= 6);

export function readLibrary(value) {
  if (value?.version !== 1 || !Array.isArray(value.presets)) return [];
  const ids = new Set();
  const names = new Set();
  return value.presets.filter((preset) => {
    const name = typeof preset?.name === 'string' && preset.name.trim().toLowerCase();
    if (!name || typeof preset.id !== 'string' || !preset.id || !validGains(preset.gains) ||
        ids.has(preset.id) || names.has(name)) return false;
    ids.add(preset.id);
    names.add(name);
    return true;
  }).map(({ id, name, gains }) => ({
    id, name: name.trim(), gains: Object.fromEntries(BANDS.map((band) => [band, gains[band]])),
  }));
}

export function validateName(value, presets, id) {
  const name = value.trim();
  if (!name) throw new Error('Enter a preset name.');
  if (presets.some((preset) => preset.id !== id && preset.name.toLowerCase() === name.toLowerCase())) {
    throw new Error('A preset already uses this name.');
  }
  return name;
}
