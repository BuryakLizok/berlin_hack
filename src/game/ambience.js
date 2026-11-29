import { belfryLights } from './belfry-lights.js';

// Large silk moths hover over the bank lamps. The smaller, fork-tailed moths
// fly farther back, near the belfry.
const moths = [
  // x, y, scale, facing, flight period, phase, plumage
  [301, 264, 1.04, 1, 8.2, -2.3, 'silk'],
  [332, 247, .67, -1, 6.4, -4.8, 'plume'],
  [659, 268, .96, -1, 7.8, -6.7, 'plume'],
  [684, 250, .7, 1, 6.1, -.8, 'silk'],
  [449, 198, .52, 1, 12.7, -7.6, 'plume'],
  [552, 167, .44, -1, 14.1, -3.1, 'silk'],
];

const silkWings = `
  <path d="M-.3-.8C-3-6.2-8.7-8.4-15-8.3l2.5 5-1.1-.2 3.8 4.3-1.4-.1q2.6 3.3 6.3 3.7l-2.3 3.1q4.7.5 7.3-4.2Q3 8 7.4 7.2L5 4.5q4.1-1.2 6.6-4.3l-1.6.3 3.9-4.2-1.5.1 2-4.8C8-8.3 3.2-5.8-.3-.8Z" fill="#cad4b3" stroke="#47676a" stroke-width="1"/>
  <path d="M-13-6.8q4.9 2.2 9.8 8.3L-9-.8Zm14.5 8.6Q6-3.7 12-6.7l-3.3 5.1Z" fill="#65777a"/>
  <path d="M-12.4-3.6q4.1.5 8.5 5l-3.7-1.2L-6 2.3Q-10 .6-12.4-3.6Zm24.2-.2q-2.5 4.1-7.8 5.4L6 .2l-3.1 1.1q4.2-3.8 8.9-5.1Z" fill="#ecd6a7"/>
  <path d="m-6.8 3.1 2.7-.2-1.1 1.6-2.2.7Zm10.6-.5 2.6.1 1.1 1.9-2.3-.6Z" fill="#57666a"/>`;

const plumeWings = `
  <path d="M0-.3C-2.2-6.1-8.4-9.3-13.7-10.4l.8 4.1 2.7 3.2-2.2-1.1 2 3 2.4 1.6-2.2-.3 4.7 3.8-4.1 5.8 1.3-.1 4.7-3.7 3.4-3.7q1.2 3 7.3 6.7l.9-.2-3.5-5.6L10 0l-1.7.3 3.3-3.2-2.1.9 2.7-3.4.3-4.3C5.6-7.2 3-5.2 0-.3Z" fill="#a8c8ba" stroke="#3e6569" stroke-width="1"/>
  <path d="M-12-8.9q4.6 4 10 9l-5.9-3.6.8 2.1-3.5-3.5Zm14 8.7 5.9-5.4 3.3-2.5-2.7 4.8-2.1.3.1 1.4Z" fill="#e3deba"/>
  <path d="m-6.2 2.9 5-1.6-6.9 6.3Zm7.9-1.8 4.4 2.2.8 3.1Z" fill="#5f9292"/>
  <path d="m-10.8-6.2 5.1 3.4m11 .6 4-3.6" fill="none" stroke="#536e77" stroke-width=".9"/>`;

function moth([x, y, scale, facing, duration, phase, plumage]) {
  return `<g transform="translate(${x} ${y}) scale(${scale * facing} ${scale})"
    style="--period:${duration}s;--phase:${phase}s;--beat:${plumage === 'silk' ? '.52s' : '.36s'}">
    <g class="hollow-moth-flight" stroke-linecap="round" stroke-linejoin="round">
      <g class="hollow-moth-wings">${plumage === 'silk' ? silkWings : plumeWings}</g>
      <path d="M-.9-3.8-3.2-6l-1.6-.6m3.2 2.2-2.2-.2M.7-4l2.4-2.6L4.5-7M2-5.4l2.1-.4" fill="none" stroke="#c8bc91" stroke-width=".85"/>
      <path d="M-.7-3.6q1.7-1 2.4.8l-.9 1.6.2 3.4L-.4 5-.9 1.8l-.9-2.2.4-1.7-1.1-1Z" fill="#e3c79a" stroke="#5e6358" stroke-width=".65"/>
    </g>
  </g>`;
}

// Each airborne fragment has a folded face and a torn or feathered trailing
// edge so that a passing light picks out a silhouette, even between flutters.
const fragments = {
  seed: `<path d="M-8.7 2.2q2.5.9 5.8-.7C-.8-1.7 3.5-4.3 10.4-3.3L7.1-1.8l1.2.2-3 1.2.8.2q-4.2 2.3-7.5 2.1l-2 2-2.5.4Z" fill="#b6bc98"/>
    <path d="M-5 2.5q3.5.2 6.1-2.9 3.3-2.6 7.4-2.7-2.6.7-4.6 2.8Q.8 2-3.2 2.8l-1.5 1.3Z" fill="#5d7772"/>
    <path d="M-8.8 2.4q-4 .4-6.3-2.5m7.2 2.8q-5.9 2-8.7.4m8.2-1.4q-3.3-1.8-3.8-3.6" fill="none" stroke="#ccbc95" stroke-width=".8"/>`,
  scale: `<path d="M-8.7.5-5-1l-.8-.9 5.5.3L5-4l6.4 1.5-2.3.4 1.2.8L5.6.9l1.4.3L1.3 4l-3.9-1.7-2 .8-1.7-1.9Z" fill="#bbcfc4"/>
    <path d="M-7 .4.4.5 5-4 2.6.6 7.9-.7 1.5 3.1l-3.8-1.7Z" fill="#637b7a"/>
    <path d="M-4.5-1.1.5-.2l3.3-2.5M3 .8l3.2-1" fill="none" stroke="#dfd8ba" stroke-width=".7"/>`,
};

function fragment(kind, x, y, scale, duration, phase, tilt) {
  return `<g transform="translate(${x} ${y}) rotate(${tilt}) scale(${scale})" style="--period:${duration}s;--phase:${phase}s">
    <g class="hollow-current">${fragments[kind]}</g>
  </g>`;
}

function wind(x, y, scale, duration, phase) {
  return `<g transform="translate(${x} ${y}) scale(${scale})" style="--period:${duration}s;--phase:${phase}s">
    <g class="hollow-wind">
      <path d="M-53 4q10-2 20-1c11 1 18-1 23-6 5-5 9-7 15-6 7 1 6 6-.1 7.1-5.8.9-10.6-2-16.1-.1 6.9-4.6 12.7.2 17.6-3.5 2.6-2.8-1.9-3.9-5.1-2.9-5.4 1.6-8.6 7.7-16.8 9.2C-27 5.7-37 1.8-53 4Z" fill="#93b4b0"/>
      <path d="M-14.4-1q8.2-3 20.5-1.1 7.8 1.3 18.4-.4 7.6-1 16-5.7-6.8 1.8-9.6 3.9l-7.6 3Q13.9.7 4-.7q-12-2.6-18.4-.3Z" fill="#748e90"/>
      <path d="M-39 5.5c10-1 17 2.1 23.9-.9M-1.7-8.2q5.1-2.1 8.1.4M27.2-1.6q10-1.6 19.4-8.3" fill="none" stroke="#bfcec1" stroke-width=".78" stroke-linecap="round"/>
    </g>
  </g>`;
}

const motion = `
.hollow-moth-flight {animation:hollow-flight var(--period) ease-in-out var(--phase) infinite}
.hollow-moth-wings {animation:hollow-flutter var(--beat) ease-in-out var(--phase) infinite alternate}
.hollow-current {animation:hollow-current var(--period) ease-in-out var(--phase) infinite}
.hollow-wind {animation:hollow-wind var(--period) ease-in-out var(--phase) infinite alternate}
@keyframes hollow-flight {
  0%,100% {transform:translate(0,0) rotate(-9deg)}
  24% {transform:translate(7px,-9px) rotate(9deg)}
  52% {transform:translate(19px,-3px) rotate(16deg)}
  78% {transform:translate(7px,5px) rotate(-4deg)}
}
@keyframes hollow-flutter {from {transform:scale(.47,.88)} to {transform:scale(1,1)}}
@keyframes hollow-current {
  0% {opacity:0;transform:translate(-7px,3px) rotate(-18deg)}
  15% {opacity:.72}
  46% {transform:translate(11px,-6px) rotate(9deg) scale(1,.55)}
  76% {opacity:.8;transform:translate(27px,-2px) rotate(-12deg)}
  100% {opacity:0;transform:translate(39px,2px) rotate(13deg)}
}
@keyframes hollow-wind {
  from {opacity:.19;transform:translate(-9px,2px) scale(1,.8)}
  to {opacity:.54;transform:translate(9px,-2px) scale(1.05,1.05)}
}
@media (prefers-reduced-motion: reduce) {
  [data-role="ambience"] * {animation:none}
  .hollow-current,.hollow-wind {opacity:.52}
}`;

export function mountAmbience(root, scenery) {
  const layer = document.createElementNS(root.namespaceURI, 'g');
  layer.setAttribute('data-role', 'ambience');
  layer.setAttribute('pointer-events', 'none');
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = `<style>${motion}</style>
    ${belfryLights()}
    ${wind(415, 354, .85, 12.4, -4.8)}
    ${wind(539, 376, .66, 10.5, -7.1)}
    ${wind(708, 191, .48, 17, -1.8)}
    ${fragment('seed', 112, 246, .72, 9, -3.3, -17)}
    ${fragment('scale', 280, 210, .6, 9.5, -6.7, 21)}
    ${fragment('seed', 392, 156, .48, 13.7, -8.2, -23)}
    ${fragment('scale', 470, 245, .5, 11.8, -2.9, -6)}
    ${fragment('scale', 608, 190, .42, 15.1, -4.4, 30)}
    ${fragment('seed', 744, 261, .76, 8.8, -3.5, -10)}
    ${moths.map(moth).join('')}`;
  root.insertBefore(layer, scenery.nextSibling);
}
