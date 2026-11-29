// Drawn in room coordinates along the beveled edge of the calibrated ceiling.
const west =
  'M254.5 52.4 246.2 47.1 233.6 38.3 219.8 36.7 204.4 35.4 195.3 29.6 188.9 25.9 177.6 22.7 167 20 148.9 23.3 136.8 18.3 122.2 13.6';
const east =
  'M254.5 52.4 265.1 47.5 278.6 42.1 289.6 43.4 297.3 37.6 306.7 31.7 320.2 28.6 331.6 26.4 340.1 17.9 350.2 9.5';
const roots = [
  [west, 6.8, -1.3],
  [east, 7.3, -4.3],
  ['M233.6 38.3 220.3 29.6 202.4 23.4 189.9 15.6 180.3 8.4', 8.1, -2.5],
  ['M254.4 49.5 260 32.8 265.1 18.3 276.5 5.2', 7.9, -5.3],
  ['M280.1 41.9 286.2 32.7 290.2 26.2 296.6 19.9', 8.7, -6.8],
];
const lowerLip =
  'M202.8 37.3 217.6 39.1 233.4 40.3 242.4 46.4 254.5 54.8 269.1 48.2 279.1 44.3 290.2 46.2 300.6 38.7 307.3 33.8';
const upperLip =
  'M202.8 37.3 211.1 32.2 221.5 30.4 227.7 24 235.1 27.8 239.9 26.2 247.1 30.1 253.7 24.5 261.5 26.4 270.2 21.9 276.8 25.9 285.1 24.3 290.7 29 299.6 27.7 307.3 33.8';
export const riftMouthPath =
  upperLip +
  ' 300.6 38.7 290.2 46.2 279.1 44.3 269.1 48.2 254.5 54.8 242.4 46.4 233.4 40.3 217.6 39.1Z';

// Silhouettes traced against the 960 × 480 backdrop. The gaps between the
// arches and the open air below the stalactites receive no reflected light.
const ceilingStone = 'M83 0H421V44L405 49 398 66 390 91 385 69 381 51 376 45 370 58 366 63 362 93 358 73 354 62 350 59 347 52 340 51 332 47 327 47 322 72 320.5 85 316 69 313 50 308 44 294 47 285 49 269 52 255 58 242 52 234 49 222 51 213 50 201 54 192 62 184 57 176 56 161 50 150 49 138 45 129 45 113 39 94 42 83 44Z';
const westArch = 'M96 95C107 71 128 60 150 63C175 66 193 87 194.8 115.8L194.8 134.4 204 136 204 140 198 139.5 197 148 195.5 150 195 158 194 158 194 179 184 179 184 158 181.5 157 181.5 150 179.7 147 179 140 176.6 137.4 176.6 131.7 181 132.4 180 114C176 90 162 76 145 76C126 75 111 88 104.5 106Z';
const centerArch = 'M193.4 124C206 99 226 88.5 248 89.3C277.2 90 303.2 116.8 306.4 148.5L315.3 149.8 315.3 154.3 309.7 155 309 161.5 305.2 162 305.2 181 291 181 291 162 286.9 160.5 286.4 154 282.3 153 282.3 148 286 147.8C283 121.7 266.7 105 246.8 105.1C228 104 210.4 119.4 203.2 135.7L194 134.3Z';
const eastArch = 'M298.8 121C318 114 340 114 355 125.3C369.3 134.5 378 147.5 383.5 166.2L374.3 173C370.2 148.5 354.3 132.2 335.5 131.7C323.4 131.2 313.3 136.1 304.7 145.8Z';
const backdrop = new URL('./drowned-belfry.webp', import.meta.url).href;

// Vary the fall across the seam. The hottest, heavier flakes travel farthest.
const cinders = [
  [209, 38, 0.37, -4, 31, 5.0, -3.4],
  [216, 39, 0.53, 5, 46, 4.7, -1.8],
  [221.5, 40, 0.34, -7, 31, 5.8, -0.7],
  [227, 40, 0.42, 6, 42, 3.9, -2.4],
  [231, 41, 0.63, -3, 61, 4.9, -1.2],
  [235, 42, 0.4, 7, 48, 4.4, -3.2],
  [239.5, 45, 0.76, -6, 61, 5.1, -2.8],
  [243, 47, 0.34, 4, 37, 3.6, -1.3],
  [246.5, 49, 0.52, -2, 52, 4.6, -0.25],
  [249, 51, 0.43, 8, 42, 4.9, -3.7],
  [252.5, 53, 0.8, -4, 72, 5.3, -1.9],
  [255.5, 54, 0.42, 5, 53, 3.9, -2.6],
  [259, 53, 0.5, -7, 47, 4.8, -4.2],
  [262.5, 51, 0.72, 4, 64, 5.1, -0.8],
  [267, 49, 0.39, -4, 38, 4.5, -2.2],
  [271, 47, 0.62, 7, 58, 5.7, -3.6],
  [276, 46, 0.36, -4, 41, 4.2, -0.9],
  [281, 45, 0.52, 6, 48, 5.2, -4.2],
  [286, 46, 0.35, -7, 34, 4.7, -2.1],
  [291, 46, 0.45, 5, 42, 5.8, -4.8],
  [213.8, 38.7, 0.54, -6, 54, 5.2, -0.9],
  [225.8, 40.1, 0.69, 7, 68, 6.3, -4.8],
  [241, 46, 0.52, -5, 63, 5.2, -3.9],
  [250.5, 51.7, 0.88, 6, 83, 6.1, -4.3],
  [265.4, 50, 0.63, -3, 74, 5.9, -2.9],
  [283.3, 45.2, 0.58, 8, 62, 5.5, -1.2],
];
const motion = `
@keyframes belfry-heat {0%,100%{opacity:.13} 48%{opacity:.3} 73%{opacity:.22}}
@keyframes belfry-vein {0%{stroke-dashoffset:.35;opacity:0} 12%{opacity:.31} 69%{opacity:.19} 83%,100%{stroke-dashoffset:-1;opacity:0}}
@keyframes belfry-ash {0%{transform:translate(0,0) rotate(-8deg);opacity:0} 14%{opacity:.86} 48%{transform:translate(var(--sway),var(--middle)) rotate(18deg);opacity:.78} 76%{opacity:.42} 96%,100%{transform:translate(var(--end),var(--fall)) rotate(-16deg);opacity:0}}
.belfry-heat {animation:belfry-heat 9s ease-in-out -1.9s infinite}
.belfry-vein {stroke-dasharray:.31 1.4;animation:belfry-vein var(--speed) ease-in-out var(--phase) infinite}
.belfry-ash {animation:belfry-ash var(--speed) ease-in-out var(--phase) infinite;opacity:0}
.belfry-summon-light {opacity:0;transition:opacity .28s ease-out}
[data-anticipating="true"] .belfry-summon-light {opacity:1}
[data-rift-leak] .belfry-ash {animation:none}
@media (prefers-reduced-motion: no-preference) {
 [data-anticipating="true"] [data-rift-leak] .belfry-ash {animation:belfry-ash var(--speed) ease-out var(--phase) infinite}
}
@media (prefers-reduced-motion: reduce) {
 .belfry-heat {animation:none;opacity:.3}
 .belfry-vein,.belfry-ash {animation:none;opacity:0}
 .belfry-summon-light {transition:none}
 [data-rift-reflection] {opacity:0!important}
 [data-anticipating="true"] [data-rift-reflection] {opacity:1!important}
 [data-rift-leak],[data-rift-ambient-embers],[data-rift-ejecta] {display:none}
 [data-rift-mouth],[data-rift-view] {transform:none!important}
}`;

function fleck(size, index, heat) {
  const shard = index % 4 === 0;
  return `<g transform="scale(${size})">
        ${size > 0.6 ? `<ellipse rx="3.4" ry="4.7" fill="url(#${heat})" opacity=".46"/>` : ''}
        <path d="${shard ? 'm-2-2.8 2.8 1 .9 3.1-1.2 1.9-2.1-2.5Z' : 'M.4-5.3C.7-3.1-.3-.9 1.1-.8 2.2 1 .7 3.3-.5 4-2.2 1.6-1.6-1.6.4-5.3Z'}" fill="${shard ? '#e46642' : '#ff8451'}"/>
        <path d="${shard ? 'm-1.1-2.2 1.5 1.1.6 2.3-.9-.6Z' : 'M.2-2.9q-.1 2 .7 2.8L-.4 2.6q-.8-2.3.6-5.5Z'}" fill="#ffd799"/>
      </g>`;
}

function cinder([x, y, size, sway, fall, speed, phase], index, heat) {
  return `<g transform="translate(${x} ${y})">
    <g class="belfry-ash" style="--sway:${sway}px;--end:${sway * -0.45}px;--middle:${fall * 0.39}px;--fall:${fall}px;--speed:${speed}s;--phase:${phase}s">
      ${fleck(size, index, heat)}
    </g></g>`;
}

export function mountRift(root, node, id) {
  const layer = node('g', {
    'data-role': 'ceiling-rift',
    'data-anticipating': 'false',
    'pointer-events': 'none',
  });
  const heat = 'belfry-heatlight-' + id;
  const shaft = 'belfry-shaft-' + id;
  const furnace = 'belfry-furnace-' + id;
  const aperture = 'belfry-aperture-' + id;
  const spill = 'belfry-spill-' + id;
  layer.innerHTML = `<defs>
    <radialGradient id="${heat}"><stop stop-color="#ffb87d" stop-opacity=".86"/><stop offset=".32" stop-color="#f47744" stop-opacity=".55"/><stop offset=".72" stop-color="#cb4539" stop-opacity=".18"/><stop offset="1" stop-color="#b43336" stop-opacity="0"/></radialGradient>
    <linearGradient id="${shaft}" gradientUnits="userSpaceOnUse" x1="245" y1="25" x2="251" y2="53"><stop stop-color="#260e1e"/><stop offset=".4" stop-color="#551d2c"/><stop offset=".7" stop-color="#873332"/><stop offset="1" stop-color="#351727"/></linearGradient>
    <radialGradient id="${furnace}"><stop stop-color="#ff9a62"/><stop offset=".26" stop-color="#f4593d" stop-opacity=".85"/><stop offset=".62" stop-color="#d32d35" stop-opacity=".5"/><stop offset="1" stop-color="#af1e31" stop-opacity="0"/></radialGradient>
    <clipPath id="${aperture}"><path d="${riftMouthPath}"/></clipPath>
    <clipPath id="${spill}-stone"><path d="${ceilingStone}"/><path d="${westArch}"/><path d="${centerArch}"/><path d="${eastArch}"/></clipPath>
    <radialGradient id="${spill}-falloff"><stop stop-color="white"/><stop offset=".38" stop-color="white" stop-opacity=".9"/><stop offset=".7" stop-color="white" stop-opacity=".48"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient>
    <mask id="${spill}-mask" maskUnits="userSpaceOnUse" x="73" y="0" width="363" height="183">
      <ellipse cx="255" cy="47" rx="179" ry="141" fill="url(#${spill}-falloff)"/>
    </mask>
    <filter id="${spill}-paint" filterUnits="userSpaceOnUse" x="73" y="0" width="363" height="183" color-interpolation-filters="sRGB">
      <feColorMatrix type="matrix" values="3.8 1.05 -.85 0 .035   .55 .06 -.18 0 0   .36 .04 -.13 0 0   0 0 0 1 0"/>
    </filter>
  </defs><style>${motion}</style>
  <g data-rift-reflection="" opacity="0" style="mix-blend-mode:screen">
    <g clip-path="url(#${spill}-stone)" mask="url(#${spill}-mask)">
      <image href="${backdrop}" width="960" height="480" filter="url(#${spill}-paint)"/>
    </g>
  </g>
  <g class="belfry-heat">
    <ellipse cx="253" cy="48" rx="51" ry="14" fill="url(#${heat})"/>
    <path d="${lowerLip}" fill="none" stroke="#e17450" stroke-width="1.05"/>
  </g>
  <g fill="none" stroke="#c55f51" stroke-width=".82" stroke-linecap="round" stroke-linejoin="round">
    ${roots.map(([d, speed, phase]) => `<path class="belfry-vein" d="${d}" pathLength="1" style="--speed:${speed}s;--phase:${phase}s"/>`).join('')}
  </g>
  <g data-rift-anticipation="" class="belfry-summon-light">
    <ellipse cx="255" cy="45" rx="77" ry="26" fill="url(#${furnace})" opacity=".76"/>
    <g fill="none" stroke="#dd493b" stroke-linecap="round" stroke-linejoin="bevel">
      <path d="M184 25.1 195.3 29.6 204.4 35.4 219.8 36.7 233.6 38.3 254.5 52.4 278.6 42.1 289.6 43.4 306.7 31.7 326.4 27.4" stroke-width="1.4"/>
      <path d="m254.4 49.5 5.6-16.7 5.1-14.5m12.2 26.4 8.9-12 4-6.5m-60.5 10.4-9.4-7-14-4.8" stroke-width=".75" opacity=".72"/>
    </g>
  </g>
  <g data-rift-rocklight="" opacity="0">
    <ellipse cx="254" cy="45" rx="73" ry="21" fill="url(#${heat})"/>
    <g fill="none" stroke="#ffc07b" stroke-width=".94" stroke-linecap="round" stroke-linejoin="round">
      ${roots.map(([d]) => `<path d="${d}"/>`).join('')}
    </g>
  </g>
  <g data-rift-mouth="" style="transform-origin:260px 54px">
    <g data-rift-outside="" clip-path="url(#${aperture})">
      <g data-rift-view="" style="transform-origin:260px 54px">
      <rect x="188" y="6" width="139" height="59" fill="url(#${shaft})"/>
      <ellipse cx="260" cy="39" rx="28" ry="12" fill="url(#${furnace})" opacity=".48"/>
      <ellipse class="belfry-summon-light" cx="258" cy="39" rx="44" ry="15" fill="url(#${furnace})"/>
      <path d="M196 22h110l2 14-10-2-6 .9-4.2-3.3-5.5-1.6-4.6 2.2-2.8-.3-1.3-3.1-5-.3-3.5 1.8-2.4 4-3.3.5.4-3-4 .8-3.6-1.6-3.9 1.5-1.7 3.2-2.2.1.6-3.2-4.4.7-5.1-1.9-6.8 1.7-4.2 4.7-5.8 1.8-5.9-.1Z" fill="#3c1929"/>
      <path d="m218 37 9-4.7 7.3-1.7 5.2 1.9 4.1-.7m11.3-1.2 3.9 1.6 4.1-.8m11.4-2.2 1.4 3 2.8.3 4.6-2.2 5.6 1.6" fill="none" stroke="#a04545" stroke-width=".53" stroke-linejoin="bevel"/>
      <path d="M194 41.5 207 37l6.2 1.1 7-1.4 5.2 2.4 7-.7 4.7 2.9 8.9.5 5.5 2.4 4.9-.1 3.4 1.6 4.2-1.8 6.4-.2 4.5-3.8 7.3-.6 3.6-3 6.8.5 9.7-3.2 9.5 2V64H194Z" fill="#542633"/>
      <path d="m220.2 36.7 5.2 2.4 6.8-.7 4.9 2.9 8.9.5 5.5 2.4m18.4-.5 4.5-3.8 7.3-.6 3.6-3 6.8.5" fill="none" stroke="#c26450" stroke-width=".55"/>
      <path d="m247.3 38 5.4.2 3.1 1 4.7-.6 3.7.6-4.1.2-1.2 1.2 4.8 1.8-6.7 2.3 1 2.4-3.8.5 1.6-3.6 4.8-1.8-4.1-1.5 1.2-1.1-2.8.1-2.9-1Z" fill="#ea7051" opacity=".8"/>
      <path d="m257.2 44.7 3.7-1.4-2.5-1.1 4.1 1.1-5.3 2.1Z" fill="#ffbc79"/>
      <path d="M193 35 212 33l6.3 1.3-1.5 1.6 7.8 2.4 1.7-.3 5.4 2.5 7 .6 5.8 3.4-3.9.3 7.7 4.7 6.5 1.6 3.7-3 8.1-2.9 1.9-2.6 8.2-1.1 5.4-4.1 6.5.1 5.9-3.1 15.8-5.5V65H193Z" fill="#2c1824"/>
      <path d="m221.8 37.6 4.5.7 5.4 2.5 7 .6 5.1 2.9-3.6.5 7.7 4.7m10.6-1.4 8-2.8 1.9-2.6 8.2-1.1 5.4-4.1" fill="none" stroke="#81413d" stroke-width=".72" stroke-linejoin="bevel"/>
      <path d="m227 26 3.4 2.5 2.8-.5 2.4 1.5 2.8-.5 1.2 3-1.8-.7-2.7.6-1.4-1.8-2.8.4Zm42.9-4 5.1 3.8 3.1-.4 3.6 2.2-1.2 2.4 2.1 2.3-3-1.4-1.1-2.3-3.8-.3-2.6-3.3Z" fill="#2b1420"/>
      </g>
      <path d="${upperLip}" fill="none" stroke="#281d29" stroke-width="3.9" stroke-linejoin="bevel"/>
      <path d="m224.5 25.4 3.1 4.4 1.6-2.1 5.1 2.2-5.3-5.9Zm21.1 3.1 2.1 5.3 4-6.6 2.5-2.3-5.1 2Zm22.9-6.6 3.4 5.1 2.2-2.7 3.7 2.6-6.4-6.6Z" fill="#34202b"/>
    </g>
    <path d="${upperLip}" fill="none" stroke="#704439" stroke-width=".95" stroke-linejoin="bevel"/>
    <path d="${lowerLip}" fill="none" stroke="#bd674c" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M213.2 38.6l12 .9m15.9 6.1 13.4 9.2 7.3-3.4m6.1-2.8 9.6-3.7m7.7.2 5 .9 6.1-4.6" fill="none" stroke="#eaa278" stroke-width=".8" stroke-linecap="round"/>
    <g class="belfry-summon-light" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="${lowerLip}" stroke="#ff6555" stroke-width="1.4"/>
      <path d="m236 42.1 6.4 4.3m6.4 4.4 5.7 4 8.3-3.9m11-4.5 5.3-2.1 5.3.9" stroke="#ffc18a" stroke-width=".75"/>
    </g>
  </g>
  <g data-rift-ambient-embers="" opacity=".42">
    ${cinders.filter((_, i) => i % 7 === 0).map((mote, i) => cinder(mote, i, heat)).join('')}
  </g>
  <g data-rift-leak="" class="belfry-summon-light">
    ${cinders.filter((_, i) => i % 7 !== 0).map((mote, i) => cinder(mote, i, heat)).join('')}
  </g>
  ${cinders
    .slice(0, 22)
    .map(
      ([x, y, size], i) =>
        `<g transform="translate(${x} ${y + 2})"><g data-rift-ejecta="" opacity="0">${fleck(size * 1.65, i, heat)}</g></g>`,
    )
    .join('')}`;
  root.append(layer);

  const glow = layer.querySelector('[data-rift-rocklight]');
  const reflection = layer.querySelector('[data-rift-reflection]');
  const jaw = layer.querySelector('[data-rift-mouth]');
  const view = layer.querySelector('[data-rift-view]');
  const ejecta = [...layer.querySelectorAll('[data-rift-ejecta]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let exposure, opening, depthView, reflectedLight;
  function fadeReflection(phase) {
    const charging = phase === 'charge';
    const target = Number(charging);
    const start = Number(getComputedStyle(reflection).opacity);
    const overlap = charging && reflectedLight?.id === 'afterglow' && reflectedLight.playState === 'running' && start > .28;
    reflectedLight?.cancel();
    reflection.style.opacity = String(target);
    if (reduced.matches || (!overlap && Math.abs(start - target) < .001)) return;
    const frames = [{ opacity: start }];
    // A second summon can begin during the first one's afterglow. Let the
    // residual light cool before the new charge overtakes it.
    if (overlap) frames.push({ offset: .32, opacity: Math.max(.22, start * .48) });
    frames.push({ opacity: target });
    reflectedLight = reflection.animate(frames, {
      id: phase, duration: charging ? 1000 : phase === 'afterglow' ? 820 : 140,
      easing: charging ? 'ease-in-out' : 'ease-out', fill: 'backwards',
    });
  }
  return {
    stoneClip: 'url(#' + spill + '-stone)',
    setAnticipating(active) {
      const state = String(Boolean(active));
      if (layer.dataset.anticipating === state) return;
      layer.dataset.anticipating = state;
      fadeReflection(active ? 'charge' : 'cancel');
    },
    open() {
      if (reduced.matches) return;
      // Arrival follows the queue update. Let the light linger on the rock
      // when a drawing emerges. Canceled requests keep their short fade.
      if (reflectedLight?.id === 'cancel' && reflectedLight.playState === 'running')
        fadeReflection('afterglow');
      // When a second drawing clears the queue, continue from the visible seam.
      const startLight = Number(getComputedStyle(glow).opacity);
      const startJaw = getComputedStyle(jaw).transform;
      const startView = getComputedStyle(view).transform;
      exposure?.cancel();
      opening?.cancel();
      depthView?.cancel();
      const timing = { duration: 1060, easing: 'ease-in-out' };
      const poses = [
        { offset: 0, opacity: startLight, depth: 1 },
        { offset: 0.22, opacity: 0.92, depth: 1.33 },
        { offset: 0.43, opacity: 0.8, depth: 1.27 },
        { offset: 1, opacity: 0, depth: 1 },
      ];
      exposure = glow.animate(
        poses.map(({ offset, opacity }) => ({ offset, opacity })),
        timing,
      );
      opening = jaw.animate(
        poses.map(({ offset, depth }) => ({
          offset,
          transform:
            offset === 0
              ? startJaw
              : `scale(${1 + (depth - 1) * 0.19}, ${depth})`,
        })),
        timing,
      );
      // The rock lip widens around the distant shaft, which stays in place.
      depthView = view.animate(
        poses.map(({ offset, depth }) => ({
          offset,
          transform:
            offset === 0
              ? startView
              : `scale(${1 / (1 + (depth - 1) * 0.19)}, ${1 / depth})`,
        })),
        timing,
      );
      ejecta.forEach((mote, i) => {
        const [x] = cinders[i];
        const drift = (x - 254) * 0.47 + ((i % 3) - 1) * 6;
        const fall = 24 + ((i * 17) % 49);
        const twist = (i % 2 ? 1 : -1) * (21 + i * 7);
        for (const animation of mote.getAnimations()) animation.cancel();
        mote.animate(
          [
            { offset: 0, opacity: 0, transform: 'translate(0,0)' },
            {
              offset: 0.12,
              opacity: 0.97,
              transform: `translate(${drift * 0.25}px,3px) rotate(${twist * 0.19}deg)`,
            },
            {
              offset: 0.56,
              opacity: 0.79,
              transform: `translate(${drift * 0.8}px,${fall * 0.41}px) rotate(${twist * 0.67}deg)`,
            },
            {
              offset: 1,
              opacity: 0,
              transform: `translate(${drift}px,${fall}px) rotate(${twist}deg)`,
            },
          ],
          {
            duration: 700 + ((i * 71) % 530),
            delay: (i * 37) % 180,
            easing: 'ease-in',
          },
        );
      });
    },
  };
}
