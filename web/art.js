// Pictures. Each style has its own object that fills up through the day; share runs from 0 to 1.
const point = (radius, degrees) => {
  const angle = ((degrees - 90) * Math.PI) / 180;
  return `${(200 + radius * Math.cos(angle)).toFixed(1)} ${(200 + radius * Math.sin(angle)).toFixed(1)}`;
};

function porcelain(share) {
  const done = share * 100;
  return `<defs>
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#dcdfe1"/></linearGradient>
    <linearGradient id="well" x1="1" y1="1" x2="0" y2="0"><stop stop-color="#fff"/><stop offset="1" stop-color="#e4e7e8"/></linearGradient></defs>
    <circle cx="200" cy="200" r="190" fill="url(#rim)"/>
    <circle cx="200" cy="200" r="184" fill="none" stroke="#1f43a5" stroke-width="1.5" opacity=".7"/>
    <circle cx="200" cy="200" r="124" fill="url(#well)" stroke="#fff" stroke-width="2.5"/>
    <g fill="none" stroke="#1f43a5" transform="rotate(-90 200 200)"><circle cx="200" cy="200" r="154" stroke-width="1.5" opacity=".45"/>
    ${done ? `<circle class="draw" cx="200" cy="200" r="154" stroke-width="13" stroke-linecap="${done < 100 ? "round" : "butt"}" pathLength="100" stroke-dasharray="${done} 100" style="--done:${done}"/>` : ""}</g>`;
}

function citrus(share) {
  const wedge = (middle, outer) =>
    `M${point(104, middle - 10.5)}L${point(outer, middle - 12.5)}A${outer} ${outer} 0 0 1 ${point(outer, middle + 12.5)}L${point(104, middle + 10.5)}Z`;
  const wedges = Array.from({ length: 10 }, (_, i) => {
    const middle = 18 + i * 36;
    const full = Math.max(0, Math.min(1, share * 10 - i));
    const juice = full
      ? `<g class="pop" style="--i:${i}"><path d="${wedge(middle, 112 + 48 * full)}" fill="#f4553f" stroke="#f4553f"/>${full > 0.6 ? `<path d="M${point(118, middle - 4)}L${point(142, middle - 5)}M${point(130, middle + 4)}L${point(150, middle + 5)}" stroke="#ff9a85" stroke-width="5"/>` : ""}</g>`
      : "";
    return `<path d="${wedge(middle, 160)}" fill="#ffd9cd" stroke="#ffd9cd"/>${juice}`;
  }).join("");
  return `<circle cx="200" cy="212" r="186" fill="#eea08d"/>
    <path d="M292 52C300 8 350-8 392 8C388 52 346 82 292 52Z" fill="#1c7a4c"/><path d="M296 50C322 40 352 26 378 14" stroke="#7cc79a" stroke-width="3" fill="none"/>
    <circle cx="200" cy="200" r="186" fill="#ff9447"/><circle cx="200" cy="200" r="174" fill="#fff4ea"/>
    <g stroke-width="12" stroke-linejoin="round" stroke-linecap="round">${wedges}</g>`;
}

function dusk(share) {
  const level = 352 - share * 276;
  const half = (y) => 84 + ((352 - y) / 310) * 32;
  const top = half(level);
  return `<defs><linearGradient id="juice" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#e5533f"/><stop offset=".55" stop-color="#c02f5c"/><stop offset="1" stop-color="#7a1f63"/></linearGradient>
    <radialGradient id="glow"><stop stop-color="#e5533f" stop-opacity=".5"/><stop offset="1" stop-color="#e5533f" stop-opacity="0"/></radialGradient>
    <clipPath id="glass"><path d="M84 42L116 340Q118 354 132 354H268Q282 354 284 340L316 42Z"/></clipPath></defs>
    <circle cx="200" cy="230" r="198" fill="url(#glow)"/><ellipse cx="200" cy="374" rx="112" ry="13" fill="#14070f" opacity=".55"/>
    <path d="M78 36L110 350Q112 370 130 370H270Q288 370 290 350L322 36Z" fill="#fff" opacity=".13"/>
    <g clip-path="url(#glass)"><rect x="80" y="30" width="240" height="330" fill="#2b1426" opacity=".55"/>
    ${share ? `<g class="rise"><rect x="80" y="${level}" width="240" height="${360 - level}" fill="url(#juice)"/><ellipse cx="200" cy="${level}" rx="${top}" ry="11" fill="#f0664c"/></g>` : ""}
    <path d="M104 60L128 322" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".22"/></g>
    <ellipse cx="200" cy="38" rx="121" ry="13" fill="none" stroke="#fff" stroke-width="3" opacity=".55"/>`;
}

const OBJECTS = { porcelain, citrus, dusk };
export const dish = (style, share) =>
  `<svg viewBox="0 0 400 400" aria-hidden="true">${OBJECTS[style](share)}</svg>`;

/** A lunch box from above, standing in for the photo a person sends. */
export const lunchBox = `<svg viewBox="0 0 320 214" aria-hidden="true"><rect width="320" height="214" fill="#b98a5e"/><path d="M0 60H320M0 132H320" stroke="#a87a50" stroke-width="3"/>
  <rect x="34" y="26" width="256" height="170" rx="20" fill="#6d4327" opacity=".55"/><rect x="30" y="18" width="256" height="170" rx="20" fill="#2c2321"/><rect x="40" y="28" width="236" height="150" rx="13" fill="#7c2f25"/>
  <rect x="40" y="28" width="112" height="150" rx="13" fill="#fbf8f0"/><path d="M58 52h8m18 14h8m22-18h8M56 96h8m32 8h8m20-16h8M62 140h8m24 16h8m22-22h8M82 82h7" stroke="#e2dccb" stroke-width="5" stroke-linecap="round"/><circle cx="96" cy="120" r="11" fill="#c5343c"/><circle cx="92" cy="116" r="3" fill="#e8747a"/>
  <rect x="150" y="28" width="5" height="150" fill="#2c2321"/><rect x="155" y="112" width="121" height="5" fill="#2c2321"/>
  <path d="M168 78C164 50 196 34 224 42C250 48 262 62 252 78C242 96 206 104 188 98C178 96 170 90 168 78Z" fill="#a4561f"/><path d="M176 74C176 54 200 44 222 50C242 55 248 64 240 74C228 88 184 94 176 74Z" fill="#cf7a2e"/><path d="M188 66C198 56 214 54 226 58" stroke="#edab5d" stroke-width="6" stroke-linecap="round" fill="none"/><path d="M250 76L266 90" stroke="#f3e6cf" stroke-width="9" stroke-linecap="round"/>
  <ellipse cx="186" cy="147" rx="22" ry="18" fill="#fffaf0"/><circle cx="186" cy="147" r="10" fill="#f5a623"/><circle cx="183" cy="144" r="3" fill="#ffd277"/>
  <g fill="#2f7d3f"><circle cx="232" cy="140" r="13"/><circle cx="250" cy="136" r="13"/><circle cx="243" cy="153" r="14"/><circle cx="260" cy="152" r="10"/></g><g fill="#5cab5f"><circle cx="229" cy="136" r="5"/><circle cx="248" cy="131" r="5"/><circle cx="240" cy="149" r="5"/></g></svg>`;

const ICONS = {
  today: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/>',
  progress: '<path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/>',
  insights: '<path d="M5 20v-7M12 20V4M19 20V9"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>',
  sitting: '<path d="M6 3v11h11v7M6 14v7M6 10h9"/>',
  moving: '<path d="M4 16v-6l4 1 2-3 4 5 6 2v4H4z"/><path d="M4 19h16"/>',
  physical: '<path d="M2 12h20M6 7v10M18 7v10M3.5 9.5v5M20.5 9.5v5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
};
export const icon = (name) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

export const googleMark =
  '<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M17.6 9.2c0-.6 0-1.2-.2-1.7H9v3.3h4.8a4.1 4.1 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.5z"/><path fill="#34A853" d="M9 18c2.4 0 4.5-.8 6-2.2l-3-2.2a5.4 5.4 0 0 1-8-2.8H1v2.3A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M4 10.7a5.4 5.4 0 0 1 0-3.4V5H1a9 9 0 0 0 0 8z"/><path fill="#EA4335" d="M9 3.6c1.3 0 2.5.5 3.4 1.3L15 2.3A9 9 0 0 0 1 5l3 2.3A5.4 5.4 0 0 1 9 3.6z"/></svg>';
