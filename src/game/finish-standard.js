// Sample a travelling wave across the woven surface, with the hoist pinned to the pole.
export function drawFinishStandard(flag, id) {
  const cloth = 'M2-63Q12-67 23-63T47-62l10-3-1 9-3 3 2 1-2 9-5 2 2 3q-14 4-26-.8T2-37Z';
  const edges = [1, 13, 25, 37, 49, 59];
  flag.innerHTML = `<defs>
    <radialGradient id="beacon-${id}"><stop stop-color="#ffdaa0" stop-opacity=".46"/><stop offset=".45" stop-color="#e5b16f" stop-opacity=".13"/><stop offset="1" stop-color="#e5b16f" stop-opacity="0"/></radialGradient>
    <linearGradient id="bronze-${id}"><stop stop-color="#355856"/><stop offset=".3" stop-color="#938068"/><stop offset=".52" stop-color="#e3ca91"/><stop offset=".73" stop-color="#aa885b"/><stop offset="1" stop-color="#515c53"/></linearGradient>
    <linearGradient id="damask-${id}" x1="0" x2="1" y1=".05" y2=".24"><stop stop-color="#802e31"/><stop offset=".17" stop-color="#bb5947"/><stop offset=".32" stop-color="#e49464"/><stop offset=".54" stop-color="#b45644"/><stop offset=".7" stop-color="#883e38"/><stop offset=".87" stop-color="#c4664c"/><stop offset="1" stop-color="#98513e"/></linearGradient>
    <pattern id="checks-${id}" width="6" height="6" patternUnits="userSpaceOnUse"><path fill="#dccc9e" d="M0 0h6v6H0z"/><path fill="#415c5a" d="M0 0h3v3H0zm3 3h3v3H3z"/></pattern>
    <clipPath id="cloth-edge-${id}"><path d="${cloth}"/></clipPath>
  </defs>
  <ellipse cx="9" cy="-58" rx="45" ry="37" fill="url(#beacon-${id})"/>
  <!-- Riveted foot, bronze ferrules and worn leather grip -->
  <path d="m-8 .5 2.5-3.2 3-1.2 1-2.8h3l1 2.8 4 1 2.6 3.4Z" fill="url(#bronze-${id})" stroke="#354749" stroke-width=".8"/>
  <path d="M-2.3-3v-65h3.4v65Z" fill="url(#bronze-${id})" stroke="#3c4a46" stroke-width=".65"/>
  <path d="M-2.4-31h3.6v12h-3.6Z" fill="#775b46"/><path d="m-2.2-28.5 3.2-1.4m-3.2 4.3 3.2-1.4m-3.2 4.4 3.2-1.5m-3.2 4.6 3.2-1.5" stroke="#b69c74" stroke-width=".65"/>
  <path d="M-3.4-32H2m-5.4 14H2m-5.4 11H2" stroke="#d1b785" stroke-width="1.25"/>
  <!-- A pierced spear finial with a small piece of amber in its setting -->
  <path d="m-.7-80 4.4 8.3-1.7 3.3-1.4 1.6-1.9-.2-3.1-4.5Z" fill="url(#bronze-${id})" stroke="#746a53" stroke-width=".8"/>
  <path d="m-.7-76 1.9 4.7-2 2-1.4-2Z" fill="#354846"/>
  <path d="m-.8-74 .9 2.7-.9 1.1-.7-1.1Z" fill="#ffdc8d"/>
  <defs><g id="woven-standard-${id}">
    <path d="${cloth}" fill="url(#damask-${id})" stroke="#633d35" stroke-width="1.4" stroke-linejoin="round"/>
    <g clip-path="url(#cloth-edge-${id})">
      <path d="M2-65h6v30H2Z" fill="url(#checks-${id})"/>
      <path d="M9-65v30" stroke="#dcc593" stroke-width="1"/>
      <path d="M11-62q8-2 15 1.6t16 .7l13-2.4m-44 22.7q9-1.6 17 1t20 .1" fill="none" stroke="#f0be85" stroke-width=".85"/>
      <path d="M12-60.5q7-1 13 1m12 1.6 13-1.3M13-41q6 0 12 1.7m11 1.3 9-.5" fill="none" stroke="#f8d6a3" stroke-width=".65" stroke-dasharray="1.1 2.2"/>
      <!-- Goldwork moth with four wings and a tapered abdomen -->
      <path d="M29-50.5Q23-56.8 15-58q1.2 7.3 9.3 10l-5 3.3q5.3 1.5 9-3.3l1.4 5 1.5-4.8q4 4.3 9 3.1l-4.5-3.3q7.3-3.5 9-9.4-8.6.9-14.1 7Z" fill="#eed49b" stroke="#865a3e" stroke-width=".75"/>
      <path d="m17.5-56.2 8.8 7-4.1-1.4Zm24.6.4-9 6.7 4.5-1.8Z" fill="#99734e"/>
      <path d="m29.6-53.2 1.4 3.4-1.4 4.3-1.4-4.3Z" fill="#fce8b4"/>
      <path d="m29-52-2.8-3m4 3 2.8-3m15.1.6 2 2.5-2 2.6-1.5-2.4Z" fill="none" stroke="#edc38b" stroke-width=".8"/>
      <path d="m14-66-2 30m28-27q-4 9-2 26" fill="none" stroke="#423e38" stroke-width="2" opacity=".15"/>
    </g>
  </g>
  ${edges.slice(0, -1).map((x, i) => `<clipPath id="fold-${id}-${i}"><rect x="${x}" y="-78" width="${edges[i + 1] - x + .55}" height="58"/></clipPath>`).join('')}</defs>
  <g data-cloth>${edges.slice(0, -1).map((_, i) => `<g clip-path="url(#fold-${id}-${i})"><use href="#woven-standard-${id}"/></g>`).join('')}</g>
  <path d="M-2.5-62.4q3.5 1.4 6.4.2m-6.4 22.8q3.4 1.2 6.4-.1" fill="none" stroke="#eee0ba" stroke-width="1.2"/>
  <path data-cord d="M1-63q-6 6-5 13t-3 12m3-13q-2 7-1 11" fill="none" stroke="#cfaa73" stroke-width=".9"/>
  <path data-tassel d="m-7-39-2.4 5.2 1.7-.6L-9-31l3.6-2.5.8-3.8Z" fill="#ad744e" stroke="#e0b27a" stroke-width=".6"/>`;
  const panels = flag.querySelectorAll('[data-cloth] use');
  const cord = flag.querySelector('[data-cord]');
  const tassel = flag.querySelector('[data-tassel]');
  let lastTick;
  return function paintStandard(ticks, reducedMotion) {
    const frame = reducedMotion ? 0 : Math.floor(ticks / 2);
    if (lastTick === frame) return;
    lastTick = frame;
    const breeze = reducedMotion ? 0 : Math.sin(frame * .087) + .26 * Math.sin(frame * .17 + .6);
    // Interpolate the same travelling wave at both sides of each panel.
    // The embroidery and hem stay joined as the ripple runs out to the fly.
    let startY = 0;
    panels.forEach((panel, i) => {
      const x = edges[i];
      const end = edges[i + 1];
      const phase = frame * .12 - end * .092;
      const endY = reducedMotion ? 0 : (end - 1) * .058 * (Math.sin(phase) + .18 * Math.sin(phase * 2));
      const slope = (endY - startY) / (end - x);
      panel.setAttribute('transform', `matrix(1 ${slope} 0 1 0 ${startY - slope * x})`);
      startY = endY;
    });
    cord.setAttribute('transform', `rotate(${breeze * 2.1} 1 -63)`);
    tassel.setAttribute('transform', `rotate(${breeze * 2.1} 1 -63) rotate(${reducedMotion ? 0 : Math.sin(frame * .087 - .7) * 7} -7 -39)`);
  };
}
