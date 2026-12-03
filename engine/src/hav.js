// The straight line between two positions (latitude, longitude, in degrees), in km. No import: read by geo.js, which the
// guide's pages use, and by content.js (the card a list shows first, modules/highlights/plan.js firstPoints), which cannot
// import geo.js (geo.js reads state.js, which reads content.js).
export function hav(a, b, c, d) {
  const R = 6371, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r;
  const h = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
