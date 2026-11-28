const lines = {
  spark:
    '<path d="m12 2 2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7Z"/>',
  wand: '<path d="m4 20 11-11 3 3L7 23zM14 4l1-3 1 3 3 1-3 1-1 3-1-3-3-1zm6 12 1-2 1 2 2 1-2 1-1 2-1-2-2-1z"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q7 7 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.3 9a2.8 2.8 0 0 1 5.4.8c0 2-2.7 2-2.7 4M12 17h.01"/>',
  flag: '<path d="M5 21V3m0 1c6-4 9 4 15 0v10c-6 4-9-4-15 0"/>',
  energy: '<path d="m14 2-10 12h7l-1 8 10-13h-7z"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-4 0h8"/>',
  play: '<path d="m7 4 14 8-14 8z" fill="currentColor"/>',
  reset: '<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>',
  rotate: '<path d="M4 8a8 8 0 1 1-1 7m1-12v6h6"/>',
  cursor: '<path d="m4 3 15 10-7 1-3 7z"/>',
  bulb: '<path d="M9 17c0-3-4-4-4-8a7 7 0 0 1 14 0c0 4-4 5-4 8zm1 3h4"/>',
  book: '<path d="M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1zm9 1v14"/>',
  x: '<path d="m6 6 12 12m0-12L6 18"/>',
  right: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  pencil: '<path d="m4 16 12-12 5 5L9 21l-6 1zM13 7l5 5M4 16l5 5"/>',
  stack: '<path d="m2 8 10-5 10 5-10 5zm0 5 10 5 10-5M2 18l10 5 10-5"/>',
  chart: '<path d="M4 20h16M6 16v-4m6 4V5m6 11V9"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
};
export const icon = (name, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${lines[name]}</svg>`;
