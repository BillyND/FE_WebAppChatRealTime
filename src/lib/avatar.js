// The picture of someone who has not chosen one: the first letter of the name on a color of their own.
// Every color keeps at least 4.5:1 against the white letter.
const COLORS = ["#b4235a", "#8e3fb0", "#5b4bc4", "#2563b8", "#0e6f8a", "#0f766e", "#2e7a4b", "#8a6100", "#a84c0c", "#b0343c", "#5d6470", "#7a4b2e"];

const cache = new Map();

export function initialsAvatar(id = "", name = "") {
  const letter = ([...name.trim()][0] || "?").toLocaleUpperCase();
  let hash = 0;
  for (const char of id || name) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  const color = COLORS[hash % COLORS.length];
  const key = color + letter;
  if (!cache.has(key)) {
    const safe = letter.replace(/[<>&"']/g, "?");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${color}"/><text x="50" y="50" dy=".36em" text-anchor="middle" font-family="system-ui,sans-serif" font-size="48" font-weight="600" fill="#fff">${safe}</text></svg>`;
    cache.set(key, `data:image/svg+xml,${encodeURIComponent(svg)}`);
  }
  return cache.get(key);
}
