import { bankLamps } from './belfry-lights.js';

export function caveLighting(root, defs, node, id, riftStoneClip) {
  const url = (key) => 'url(#' + key + '-' + id + ')';
  function gradient(key, stops, linear = false) {
    const gradient = node(linear ? 'linearGradient' : 'radialGradient', { id: key + '-' + id });
    for (const [offset, color, opacity] of stops) {
      gradient.append(node('stop', {offset, 'stop-color': color, 'stop-opacity': opacity}));
    }
    defs.append(gradient);
  }
  gradient('night', [[0, '#03070e', .64], [.58, '#02060c', .74], [1, '#010309', .95]]);
  gradient('blackout', [[0, '#020409', .985], [.58, '#010308', .992], [1, '#010206', 1]]);
  gradient('opening', [[0, 'black', 1], [.35, 'black', .93], [.73, 'black', .46], [1, 'black', 0]]);
  gradient('fireglow', [[0, '#ffb33e', .48], [.23, '#ff932a', .23], [.65, '#ff893d', .085], [1, '#ffa93f', 0]]);
  gradient('wand-glow', [[0, '#fff3b3', .9], [.13, '#ffc969', .63], [.38, '#ff9a48', .34], [.74, '#fd7036', .11], [1, '#dc5432', 0]]);
  gradient('lensglow', [[0, '#fffce4', .85], [.12, '#e1f6ff', .48], [1, '#bbdcff', 0]]);
  gradient('beam-edge', [[0, 'black', 1], [.58, 'black', .94], [1, 'black', 0]], true);
  gradient('beam-air', [[0, '#e6f6ff', .26], [.52, '#d2edff', .15], [1, '#a0d3ff', 0]], true);
  const soft = node('filter', { id: 'penumbra-' + id, x: '-25%', y: '-50%', width: '150%', height: '200%' });
  soft.append(node('feGaussianBlur', { stdDeviation: 5 }));
  defs.append(soft);
  const emberStyle = node('style');
  emberStyle.textContent = `
    [data-role="wand-embers"] { display: none }
    @media (prefers-reduced-motion: no-preference) {
      [data-role="wand-embers"] { display: inline }
      .wand-cinder { animation: wand-cinder var(--life) var(--delay) ease-out infinite }
      @keyframes wand-cinder {
        0% { opacity: 0; transform: translate(0, 0) scale(.55) }
        18% { opacity: .93 }
        100% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(.45) }
      }
    }`;
  defs.append(emberStyle);
  const mask = node('mask', { id: 'exposure-' + id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 960, height: 480, 'mask-type': 'luminance' });
  const room = { x: 0, y: 0, width: 960, height: 480 };
  mask.append(node('rect', { ...room, fill: 'white' }));
  const opening = (cx, cy, rx, ry, opacity = 1) =>
    node('ellipse', { cx, cy, rx, ry, opacity, fill: url('opening') });
  const footlight = opening(0, 0, 36, 46);
  const riftLight = node('g');
  const reflection = opening(260, 65, 175, 120);
  reflection.setAttribute('clip-path', riftStoneClip);
  riftLight.append(reflection, opening(253, 60, 32, 37));
  riftLight.style.cssText = 'opacity:0;transition:opacity .25s ease-out';
  // Keep the red opening readable at rest. Summons briefly light the surrounding stone.
  const ambient = node('g');
  ambient.append(opening(260, 50, 87, 45, .57), opening(824, 245, 63, 54, .69),
    opening(751, 277, 84, 44, .65), opening(492, 72, 111, 50, .66));
  for (const [x, y] of bankLamps)
    ambient.append(opening(x, y - 3, 70, 53, .75), opening(x, y + 10, 64, 12, .5));
  const crack = node('g');
  crack.append(opening(254, 43, 108, 35, .83), riftLight);
  mask.append(ambient, crack, footlight);
  defs.append(mask);
  const darkness = node('rect', { ...room, fill: url('night'), mask: url('exposure'), 'data-role': 'cave-darkness' });
  const clip = node('clipPath', { id: 'light-room-' + id });
  clip.append(node('rect', room));
  defs.append(clip);
  const atmosphere = node('g', { 'pointer-events': 'none', 'clip-path': url('light-room') });
  root.append(darkness, atmosphere);

  function attach(kind, bounds, wandGrip) {
    const hole = node('g');
    const glow = node('g', { 'data-light': kind });
    const tip = wandGrip?.tip ?? { x: bounds.x + bounds.width * .91, y: bounds.y + bounds.height * .5 };
    const origin = `translate(${tip.x} ${tip.y})`;
    const reveal = node('g', { transform: origin });
    const tint = reveal.cloneNode();
    hole.append(reveal);
    glow.append(tint);
    let flame;
    if (kind === 'torch') {
      reveal.append(opening(0, 0, 208, 176));
      tint.append(node('ellipse', { rx: 208, ry: 176, fill: url('fireglow') }));
      flame = node('g', { class: 'torch-wick' });
      flame.append(
        node('path', { d: 'M-5 3Q-9-2-5-9l2-5q-1 6 2 6 4-5 1-15 8 8 5 15l4-4C10-4 6 3 1 4Z', fill: '#e9854e' }),
        node('path', { d: 'M-3 2Q-5-2-2-7l2 2 3-9Q6-6 2 0l3-2-2 4Z', fill: '#ffe7a3' }),
        node('path', { d: 'm-4-19 2-5 .7 3-2 3Zm10-3 1-5 1 2-1 4Z', fill: '#ffb578' }),
      );
      tint.append(flame);
      tint.setAttribute('class', 'torch-flame');
    } else if (wandGrip) {
      tint.setAttribute('data-role', 'wand-tip');
      reveal.append(opening(0, 0, 54, 50, .55));
      tint.append(
        node('circle', { r: 36, fill: url('fireglow') }),
        node('circle', { r: 14, fill: url('wand-glow') }),
        node('circle', { r: 1.5, fill: '#fff2b3' }),
      );
      const embers = node('g', { 'data-role': 'wand-embers' });
      const { hilt } = wandGrip;
      const length = Math.hypot(tip.x - hilt.x, tip.y - hilt.y) || 1;
      const ux = (tip.x - hilt.x) / length, uy = (tip.y - hilt.y) / length;
      for (const [along, across, life, delay] of [[12, -6, 1.15, -.45], [8, 5, 1.4, -1.1], [16, 2, 1.7, -.25]]) {
        embers.append(node('path', {
          d: 'M0-1.7Q1.6-.1.2 1.2-.9 1.5-1 .4Z', fill: '#ffd082', class: 'wand-cinder',
          style: `--dx:${along * ux - across * uy}px;--dy:${along * uy + across * ux}px;--life:${life}s;--delay:${delay}s`,
        }));
      }
      tint.append(embers);
    } else {
      const cone = { d: 'M0 -3 Q135 -24 325 -80 Q348 0 325 80 Q135 24 0 3Z', filter: url('penumbra') };
      reveal.append(opening(0, 0, 47, 39), node('path', { ...cone, fill: url('beam-edge') }));
      tint.append(
        node('path', { ...cone, fill: url('beam-air') }),
        node('path', { d: 'M0-2 126-21 62-8 3 1Zm0 3 128 20-77-8Z', fill: '#d9f1f1', opacity: '.09' }),
        node('circle', { r: 10, fill: url('lensglow') }),
        node('path', { d: 'm0-5 1.4 3.8L9 0 1.5 1.2 0 5-1 1-4 .1-1-1Z', fill: '#f3fff2' }),
      );
    }
    mask.append(hole);
    atmosphere.append(glow);
    return {
      aim(artRotation) {
        const pose = artRotation ? artRotation + ' ' + origin : origin;
        reveal.setAttribute('transform', pose);
        tint.setAttribute('transform', pose);
      },
      pose(transform, radians, reverseBeam) {
        if (reverseBeam) transform += ` translate(${2 * bounds.x + bounds.width} 0) scale(-1 1)`;
        if (flame) flame.setAttribute('transform', 'rotate(' + (-radians * 180 / Math.PI) + ')');
        hole.setAttribute('transform', transform);
        glow.setAttribute('transform', transform);
      },
      visible(show) {
        for (const group of [hole, glow]) group.setAttribute('visibility', show ? 'visible' : 'hidden');
      },
      remove() {
        hole.remove();
        glow.remove();
      },
    };
  }
  function setHardcore(enabled) {
    darkness.setAttribute('fill', url(enabled ? 'blackout' : 'night'));
    ambient.setAttribute('display', enabled ? 'none' : 'inline');
    crack.setAttribute('display', enabled ? 'inline' : 'none');
    footlight.setAttribute('rx', enabled ? 36 : 64);
    footlight.setAttribute('ry', enabled ? 46 : 59);
    footlight.setAttribute('opacity', enabled ? 1 : .63);
  }
  return { setHardcore, attach, footlight, riftLight, wandGlow: url('wand-glow') };
}
