// All coordinates are world units. A complete motif is shared by every SVG
// instance of it, including the ink contour, shaded planes and lit edges.
const motifs = {
  'wand-cinder': `
    <path d="M.5-4c-.2 2 1.9 2.2 1.5 4.3C1.7 2.6-.5 3.5-1.7 2.1-3 .4-.8-.8.5-4Z" fill="#e87d42"/>
    <path d="M0-1.1Q1.7.1.3 2.1-1.9 2.2-.9.5Z" fill="currentColor"/>`,
  'slate-flake': `
    <path d="m-5.4-.9 2.6-2.5 5.1.4 3 2.7L1.4 3l-4.6-.9Z" fill="#43535b" stroke="#293942" stroke-width="1"/>
    <path d="m-5.2-1 2.5-2.1 4.7.4.6 1.3L-.6 1Z" fill="currentColor"/>
    <path d="m-.6 1 3.3-2.4L5 .1 1.2 2.7Z" fill="#728781"/>
    <path d="m-4.8-1 2.4-1.7 3.5.2M.1.6l1.7-1.4" fill="none" stroke="#e0d7b9" stroke-width=".8"/>`,
  'slate-splinter': `
    <path d="m-7 1.8 4.8-4.6 6.5-.5 2.5 1.1L.5 1.7l-5 1.1Z" fill="#46535a" stroke="#293941" stroke-width=".9"/>
    <path d="m-6.2 1.5 4.7-3.7 5.7-.6L-.9.1Z" fill="currentColor"/>
    <path d="m-2.6 1.1 6.8-2.9m-8.3 2.4 2.6-2" stroke="#dfdbc4" fill="none" stroke-width=".8"/>`,
  'slate-cluster': `
    <path d="m-4.9 1.2.3-3.4L-.4-5l4 1.8 1 4.6-4.3 2.8Z" fill="#4a5960" stroke="#293942" stroke-width="1"/>
    <path d="m-4.4-2.1 4-2.4 2.9 1.3-2 2.9-4.4.4Z" fill="currentColor"/>
    <path d="m.7.1 2-2.8 1.1 4.1-3.7 2.1Z" fill="#748985"/>
    <path d="m-3.5-2.1 3.1-1.7 1.5.6m-2 4L.5.1l1.2-.3" fill="none" stroke="#e1d2a7" stroke-width=".8"/>
    <path d="m5.2-2.7 1.8-1 .9 1.6-1.8.5Z" fill="#a3b4a8"/>`,
  'silk-filament': `
    <path d="M-8.2 3.5c5.6 1 3.9-5.2 8.4-5.9 3.3-.5 4.8 2.6 7.9-1.2-1.6 4.5-5.3 2-7.6 2.8C-3.3.2-2.7 5.9-8.2 3.5Z" fill="currentColor" stroke="#425653" stroke-width=".55"/>
    <path d="M-7 3.6c4.1.4 3.5-5 7.3-5.5 3.3-.5 4.3 1.9 6.7-.5" stroke="#e6dfb9" fill="none" stroke-width=".65"/>
    <path d="m7.1-3.6 1.1-1.2.5.8-.8 1.1Z" fill="#f0deaa"/>`,
  'wing-scale': `
    <path d="M-6.8 2.9c-.1-4.1 4-6.8 8-6.6l4.4-1.2L5-1.6l1.2 1-3.4 3.3C-.4 5-4 4.2-6.8 2.9Z" fill="#446d6d" stroke="#334d51" stroke-width=".8"/>
    <path d="M-5.7 2.7q2.3-5.7 8-5.5l2.4-.8-2.2 3.1Z" fill="currentColor"/>
    <path d="M-5 2.6Q-.4.8 3.8-2.5M-.7 1.2l2.6.4m-4.1.6 1.1-2.1" stroke="#e1ce9c" fill="none" stroke-width=".7"/>`,
  'rift-fork': `
    <path d="m-4-7.2 4.5 4.6 3-.8L1.9-.5l3 5.9L1 .8-.4 3.1l-1-5.2-3.9-1.8 3.8.1Z" fill="#e36e45" stroke="#85473a" stroke-width="1.1"/>
    <path d="m-3.2-5.7 3.6 3.9 1.5-.4L.6-.3l2.8 4L.5.5-.3 1.8l-.3-4Z" fill="currentColor"/>
    <path d="m-2.2-4.5 2.6 3.4L0 .5" fill="none" stroke="#fff2bd" stroke-width=".85"/>
    <path d="m4.8 6 1 1.9-.1 1.6-1.3-2Z" fill="#ed9b58"/>`,
  'rift-ember': `
    <path d="m-1.5-6 .5 3.4 2-1 1 3.8-2.9 5.9-2-3.1.6-3.5-1.8.6Z" fill="#ad503d" stroke="#683c38" stroke-width=".85"/>
    <path d="m-1.6-3.1 1.1 2L1-2.3.9.5l-2 3.2-.7-2.1.8-2Z" fill="currentColor"/>
    <path d="m-.4-.4.8-.6-.2 2.5-1 1.1Z" fill="#ffdf94"/>`,
  'brass-glint': `
    <path d="m0-6.8 1.7 4.9 4.5 1.4-4.3 1.9L.4 6-1.3 1.9-5.9.4l4-2.3Z" fill="#ac8855" stroke="#675c47" stroke-width=".75"/>
    <path d="M0-5.7.4 0l4.5-.4-3.7 1L.5 4.9.1.7l-4 .1 3.2-1.4Z" fill="currentColor"/>
    <path d="m0-3.5.6 2.9 2-.2-2.1 1L0 2.5-.2.2-2 .6l1.7-1.2Z" fill="#fff4c3"/>`,
  'brass-chip': `
    <path d="m-1.1-5.1 3.4 4.2L1.9 4l-3.3 1.4L-2.8.7Z" fill="#b48c59" stroke="#715d41" stroke-width=".9"/>
    <path d="M-1-4 1.2-.9l-1 4.7-1.9-2.5Z" fill="currentColor"/>
    <path d="m-1-3.8.5 3.3-.6 2.8" stroke="#ffefbd" fill="none" stroke-width=".8"/>`,
  'rift-unfurl': `
    <g stroke-linejoin="round"><path d="m-31-1 10 1.6 5.2 3.6 6.8-.9 8 7.2 7.2-7.7 7.8 1.1 5-4.3L30-2 22 1.7l-6.2 4.8-7.4-1.2L-.4 13-10 5.6l-6.5.5-6.6-3.6Z" fill="#c86043"/>
    <path d="m-28-.7 7 1.9 5.5 3.6 6.9-.7 8 6.5 7.2-7.4 7.5.9 6-4.6 6.8-1.6" fill="none" stroke="#ffdda1" stroke-width="1.25"/>
    <path d="m-22 7 6 1 4 3.3M9 11l6-3.3 5 .1M-2 17l2 2.8L3 16" fill="none" stroke="#efa975" stroke-width="1"/></g>`,
  'impact-skirt': `
    <path d="M-31 1q5-1.8 10.3-1.5l-5-4.1q6.6 1.4 10.1 3l-4.6-8.2q6.8 5.1 11.1 7.5l5.8 1.8-13.4.9Zm62 0q-6-1.6-10.6-1.5l5.5-4.6q-6.1 2.1-10.4 3.5l4.6-7.3q-6.7 4.7-11 6.7L3-.1l13.3 1.3Z" fill="currentColor" stroke="#4c595b" stroke-width=".85"/>
    <path d="m-28 .2 10-.6m-5.1-3.3 8.7 2m-4.4-5.1 8 5.2M28 .3l-9-.7m4.2-3.2-7 2.1m1.3-3.7-6.6 3.7" fill="none" stroke="#e6dbc0" stroke-width=".8"/>`,
};

const debris = {
  grit: ['slate-flake', 'slate-splinter', 'slate-cluster'],
  silk: ['wing-scale', 'silk-filament', 'wing-scale'],
  rift: ['rift-fork', 'rift-ember', 'rift-fork'],
  spark: ['brass-glint', 'brass-chip'],
  ember: ['wand-cinder'],
};

const gravity = {
  grit: 0.15,
  silk: 0.034,
  rift: 0.035,
  spark: 0.066,
  ember: -0.012,
};

export function mountGameParticles(defs, layer, svgNode, id) {
  const prefix = 'debris-' + id + '-';
  for (const [name, drawing] of Object.entries(motifs)) {
    const symbol = svgNode('symbol', {
      id: prefix + name,
      viewBox: '-32 -32 64 64',
      overflow: 'visible',
    });
    symbol.innerHTML = drawing;
    defs.append(symbol);
  }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const active = [],
    free = [];
  function stamp(
    name,
    color,
    node = svgNode('use', { x: -32, y: -32, width: 64, height: 64 }),
  ) {
    node.setAttribute('href', '#' + prefix + name);
    node.setAttribute('color', color);
    return node;
  }

  function paintGesture(p, t) {
    p.node.setAttribute(
      'transform',
      `translate(${p.x} ${p.y}) scale(${p.size * (0.48 + t * 1.28)} ${p.size * (0.5 + Math.sin(t * Math.PI) * 0.55)})`,
    );
    p.node.setAttribute('opacity', 0.84 * (1 - t * t));
  }

  function paintFragment(p, t) {
    const scale = p.size * (1 - 0.32 * t);
    const turn =
      p.kind === 'silk' ? 0.49 + 0.51 * Math.abs(Math.cos(t * 5 + p.phase)) : 1;
    p.node.setAttribute(
      'transform',
      `translate(${p.x} ${p.y}) rotate(${p.angle}) scale(${scale * turn} ${scale})`,
    );
    p.node.setAttribute('opacity', Math.min(1, p.life / 9));
  }

  function spawn(name, color, state) {
    const node = active.length >= 68 ? active.shift().node : free.pop();
    state.node = stamp(name, color, node);
    state.node.setAttribute('data-kind', state.kind);
    state.total = state.life;
    if (state.kind === 'gesture') paintGesture(state, 0);
    else paintFragment(state, 0);
    active.push(state);
    layer.append(state.node);
  }

  function burst(x, y, count, colors, power = 1, drift = 0, kind = 'grit') {
    if (reduced.matches) return;
    const choices = debris[kind];
    for (let i = 0; i < count; i++) {
      const name = choices[i % choices.length];
      const descending = kind === 'rift';
      const side = i % 2 ? 1 : -1;
      const speed = (0.36 + Math.random() * 1.95) * power;
      const size =
        (0.63 + Math.random() * 0.43) * Math.min(1.15, 0.48 + power * 0.54);
      spawn(name, colors[i % colors.length], {
        kind,
        x: x + side * Math.random() * (descending ? 15 : 5),
        y: y + (descending ? Math.random() * 4 : 0),
        vx: side * speed + drift,
        vy: (descending ? 1 : -1) * (0.95 + Math.random() * 3.5) * power,
        spin: (Math.random() - 0.5) * (kind === 'grit' ? 19 : 8),
        angle: Math.random() * 135 - 65,
        size,
        life: 17 + Math.floor(Math.random() * 18) + (kind === 'silk' ? 13 : 0),
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  function gesture(name, x, y, color, size = 1) {
    if (reduced.matches) return;
    spawn(name, color, {
      kind: 'gesture',
      x,
      y,
      angle: 0,
      size,
      life: name === 'rift-unfurl' ? 17 : 13,
    });
  }

  function advance() {
    const suppressMotion = reduced.matches;
    for (let i = active.length - 1; i >= 0; i--) {
      const p = active[i];
      if (--p.life <= 0 || suppressMotion) {
        p.node.remove();
        free.push(p.node);
        active.splice(i, 1);
        continue;
      }
      const t = 1 - p.life / p.total;
      if (p.kind === 'gesture') {
        paintGesture(p, t);
        continue;
      }
      const silk = p.kind === 'silk';
      p.vy += gravity[p.kind];
      p.vx *= silk ? 0.964 : 0.984;
      p.x += p.vx + (silk ? Math.sin(t * 6.2 + p.phase) * 0.63 : 0);
      p.y += p.vy;
      p.angle += p.spin;
      paintFragment(p, t);
    }
  }
  return { burst, gesture, advance, stamp };
}
