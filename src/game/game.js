import Matter from 'matter-js';
import { makeModule } from './silhouette.js';

const { Bodies, Body, Composite, Engine, Query } = Matter;
const landscape = new URL('./landscape.svg', import.meta.url).href;
const portrait = new URL('./milo-portrait.svg', import.meta.url).href;
const SVG = 'http://www.w3.org/2000/svg';
const WIDTH = 960,
  HEIGHT = 480,
  FLOOR = 299;
const LEFT_EDGE = 360,
  RIGHT_EDGE = 608;
const START = 216,
  GOAL = 805,
  RADIUS = 13,
  TICK = 1000 / 60;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const degrees = (rad) => (rad * 180) / Math.PI;

function svgNode(tag, attributes = {}) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes))
    node.setAttribute(key, value);
  return node;
}

function createScene(container) {
  const root = svgNode('svg', {
    viewBox: '0 0 960 480',
    width: '100%',
    height: '100%',
    'aria-hidden': 'true',
    preserveAspectRatio: 'xMidYMid meet',
  });
  root.style.cssText =
    'display:block;width:100%;height:auto;aspect-ratio:2/1;touch-action:pan-y;user-select:none;overflow:hidden';
  root.append(
    svgNode('image', { href: landscape, width: WIDTH, height: HEIGHT }),
  );

  const prop = svgNode('g', { 'data-role': 'object' });
  prop.style.cssText = 'cursor:grab;touch-action:none';
  const art = svgNode('image', { 'pointer-events': 'none' });
  // The larger transparent hit area also makes delicate and hollow objects draggable.
  const hit = svgNode('rect', { fill: 'transparent' });
  const handles = svgNode('path', {
    fill: 'none',
    stroke: '#fff7d8',
    'stroke-width': 2.5,
    'stroke-linecap': 'round',
    opacity: '.9',
    'pointer-events': 'none',
  });
  prop.append(hit, art, handles);
  const shadow = svgNode('ellipse', {
    cy: FLOOR + 1,
    rx: 20,
    ry: 3,
    fill: '#55794f',
    opacity: '.23',
  });
  const walker = svgNode('g', {
    'data-role': 'milo',
    'pointer-events': 'none',
  });
  walker.innerHTML = `
    <g stroke="#414139" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
      <g data-leg="back"><path d="m-6-17-6 11 4 3 8-9Z" fill="#cb832d"/><path d="m-13-8 4 2 1 5q-7 4-12 0-1-2 7-7Z" fill="#5a5144"/></g>
      <path d="m-8-38-5 7-4 8 4 3 8-7 5-8Z" fill="#dc9633"/>
      <path d="M-12-40q9-6 18-3 8 10 5 23-9 8-21 1-6-8-2-21Z" fill="#f4af35"/>
      <path d="M-8-19q7 3 17-1l-1 5-15 2Z" fill="#6a6350"/>
      <ellipse cx="3" cy="-30" rx="3.8" ry="5.2" fill="#a9d7a9" stroke-width="1.4"/>
      <g data-leg="front"><path d="m3-17 6-1 4 13-6 3Z" fill="#e9a334"/><path d="m7-6 6-2q3 4 7 4 3 4-1 5L7 0Z" fill="#575145"/></g>
      <g data-arm="front"><path d="m7-38 8 4 5-5 4 4-7 9q-2 2-5 0l-8-6Z" fill="#ffc450"/><path d="m18-39 4-3 3 2 2 5-4 2-5-2Z" fill="#575145"/></g>
    </g>`;
  const head = svgNode('image', {
    href: portrait,
    x: -30,
    y: -81,
    width: 58,
    height: 51,
  });
  walker.append(head);
  const overlay = svgNode('g', {
    'pointer-events': 'none',
    'aria-hidden': 'true',
  });
  const effects = svgNode('g', { 'pointer-events': 'none' });
  root.append(shadow, prop, walker, overlay, effects);
  container.append(root);
  return {
    root,
    prop,
    art,
    hit,
    handles,
    shadow,
    walker,
    overlay,
    effects,
    backLeg: walker.querySelector('[data-leg=back]'),
    frontLeg: walker.querySelector('[data-leg=front]'),
    arm: walker.querySelector('[data-arm]'),
  };
}

function frameCorners({ x, y, width, height }) {
  const x1 = x - 5,
    y1 = y - 5,
    x2 = x + width + 5,
    y2 = y + height + 5;
  return `M${x1} ${y1 + 7}v-7h7M${x2 - 7} ${y1}h7v7M${x2} ${y2 - 7}v7h-7M${x1 + 7} ${y2}h-7v-7`;
}

export function mountGame(container, { onResult = () => {} } = {}) {
  const scene = createScene(container);
  if (!container.hasAttribute('tabindex')) container.tabIndex = 0;
  const engine = Engine.create({
    positionIterations: 8,
    velocityIterations: 6,
  });
  const banks = [
    Bodies.rectangle((LEFT_EDGE - 200) / 2, FLOOR + 170, LEFT_EDGE + 200, 340, {
      isStatic: true,
      friction: 0.95,
    }),
    Bodies.rectangle(
      (RIGHT_EDGE + WIDTH + 200) / 2,
      FLOOR + 170,
      WIDTH + 200 - RIGHT_EDGE,
      340,
      { isStatic: true, friction: 0.95 },
    ),
  ];
  const milo = Bodies.circle(
    START,
    FLOOR - RADIUS,
    RADIUS,
    {
      label: 'Milo',
      density: 0.0013,
      friction: 0,
      frictionStatic: 0,
      restitution: 0,
      frictionAir: 0.003,
    },
    18,
  );
  Body.setInertia(milo, Infinity);
  Composite.add(engine.world, [...banks, milo]);
  let mode = 'build',
    module = null,
    saved = null,
    loadId = 0,
    pending = false,
    destroyed = false;
  let left = false,
    right = false,
    facing = 1,
    drag = null,
    colliderVisible = false;
  let request = 0,
    previousTime = 0,
    accumulator = 0,
    ticks = 0,
    stepCooldown = 0;
  let lastProgress = START,
    still = 0;

  function paint() {
    container.dataset.mode = mode;
    const { x, y } = milo.position;
    const feet = y + RADIUS;
    const walk =
      mode === 'running' && Math.abs(milo.velocity.y) < 2.8
        ? Math.sin(ticks * 0.31)
        : 0;
    scene.walker.setAttribute(
      'transform',
      `translate(${x} ${feet}) scale(${facing} 1)`,
    );
    scene.frontLeg.setAttribute('transform', `rotate(${walk * -23} 3 -16)`);
    scene.backLeg.setAttribute('transform', `rotate(${walk * 23} -5 -16)`);
    scene.arm.setAttribute('transform', `rotate(${walk * 12} 5 -35)`);
    scene.shadow.setAttribute('cx', x);
    scene.shadow.setAttribute(
      'visibility',
      (x < LEFT_EDGE || x > RIGHT_EDGE) && feet < FLOOR + 10
        ? 'visible'
        : 'hidden',
    );
    scene.prop.setAttribute('visibility', module ? 'visible' : 'hidden');
    if (!module) return;
    const { position, angle, parts } = module.body;
    scene.prop.setAttribute(
      'transform',
      `translate(${position.x} ${position.y}) rotate(${degrees(angle)})`,
    );
    scene.prop.style.pointerEvents = mode === 'build' ? 'auto' : 'none';
    scene.handles.setAttribute(
      'visibility',
      mode === 'build' ? 'visible' : 'hidden',
    );
    if (colliderVisible) {
      const colliders = parts.length > 1 ? parts.slice(1) : parts;
      scene.overlay.replaceChildren(
        ...colliders.map((part) =>
          svgNode('polygon', {
            points: part.vertices.map((p) => `${p.x},${p.y}`).join(' '),
            fill: '#39f5bd',
            'fill-opacity': '.25',
            stroke: '#084e47',
            'stroke-width': 1,
          }),
        ),
      );
    }
  }

  function savePlacement() {
    saved = {
      x: module.body.position.x,
      y: module.body.position.y,
      angle: module.body.angle,
    };
    paint();
  }

  function neutral(body, pos, angle = 0) {
    Body.setPosition(body, pos);
    Body.setAngle(body, angle);
    Body.setVelocity(body, { x: 0, y: 0 });
    Body.setAngularVelocity(body, 0);
    body.force.x = 0;
    body.force.y = 0;
    body.torque = 0;
  }

  function reset() {
    if (destroyed) return;
    cancelAnimationFrame(request);
    mode = 'build';
    ticks = 0;
    left = false;
    right = false;
    facing = 1;
    drag = null;
    stepCooldown = 0;
    still = 0;
    lastProgress = START;
    scene.prop.style.cursor = 'grab';
    scene.effects.replaceChildren();
    scene.walker.setAttribute('visibility', 'visible');
    delete container.dataset.outcome;
    neutral(milo, { x: START, y: FLOOR - RADIUS });
    if (module && saved) neutral(module.body, saved, saved.angle);
    Engine.clear(engine);
    // Clearing cached contacts also clears Matter's detector body list. A retry
    // reuses the same bodies, so explicitly reindex them for the next tick.
    Composite.setModified(engine.world, true, false, false);
    paint();
  }

  async function place(asset) {
    if (destroyed) return false;
    const id = ++loadId;
    pending = true;
    let next;
    try {
      next = await makeModule(asset);
    } finally {
      if (id === loadId) pending = false;
    }
    if (destroyed || id !== loadId) {
      URL.revokeObjectURL(next.url);
      return false;
    }
    reset();
    if (module) {
      Composite.remove(engine.world, module.body);
      URL.revokeObjectURL(module.url);
    }
    module = next;
    const { body, url, origin, bounds, width, height } = module;
    body.label = asset.name || 'Imagined object';
    scene.art.setAttribute('href', url);
    for (const [key, value] of Object.entries({
      x: -origin.x,
      y: -origin.y,
      width,
      height,
    }))
      scene.art.setAttribute(key, value);
    for (const [key, value] of Object.entries({
      x: bounds.x - 7,
      y: bounds.y - 7,
      width: bounds.width + 14,
      height: bounds.height + 14,
    }))
      scene.hit.setAttribute(key, value);
    scene.handles.setAttribute('d', frameCorners(bounds));
    container.dataset.geometry = next.geometry;
    container.dataset.colliderParts = String(
      body.parts.length > 1 ? body.parts.length - 1 : 1,
    );
    Composite.add(engine.world, body);
    // Set the drawing on the left, ready for the player to arrange.
    Body.setPosition(body, {
      x: 240 - bounds.x - bounds.width / 2,
      y: 175 - bounds.y - bounds.height / 2,
    });
    savePlacement();
    return true;
  }

  function rotate(amount) {
    if (!module || mode !== 'build' || !Number.isFinite(amount)) return false;
    Body.rotate(module.body, (amount * Math.PI) / 180);
    savePlacement();
    return true;
  }

  function moveTo(x, y) {
    Body.setPosition(module.body, {
      x: clamp(x, 20, WIDTH - 20),
      y: clamp(y, 28, FLOOR + 63),
    });
    savePlacement();
  }

  function finish(success, reason) {
    mode = 'finished';
    container.dataset.outcome = success ? 'success' : 'failure';
    if (!success && milo.position.y > FLOOR + 80) {
      const x = milo.position.x,
        y = milo.position.y + 5;
      scene.walker.setAttribute('visibility', 'hidden');
      scene.effects.append(
        svgNode('path', {
          d: `M${x - 34} ${y}q18 3 34-1t34 0m-46-7-7-8m16 3-2-11m10 14 9-9`,
          fill: 'none',
          stroke: '#ecf8df',
          'stroke-width': 4,
          'stroke-linecap': 'round',
        }),
      );
    }
    if (success) {
      for (let i = 0; i < 15; i++) {
        const angle = (2 * Math.PI * i) / 15;
        const x = GOAL + Math.cos(angle) * (i % 2 ? 59 : 74);
        const y = FLOOR - 65 + Math.sin(angle) * 40;
        scene.effects.append(
          svgNode('rect', {
            x,
            y,
            width: 3.5,
            height: 8,
            rx: 1.5,
            fill: ['#e98a51', '#f5ca55', '#558f78'][i % 3],
            transform: `rotate(${i * 31} ${x} ${y})`,
          }),
        );
      }
    }
    paint();
    onResult({ success, reason });
  }

  // A grounded robot can step over the lip of a drawing. The test only examines
  // the actual collider immediately in front of a foot, so empty air cannot lift it.
  function tryStep(direction) {
    if (!module || stepCooldown > 0 || Math.abs(milo.velocity.y) > 1.9) return;
    const x = milo.position.x,
      foot = milo.position.y + RADIUS;
    const support = [...banks, module.body];
    if (!Query.point(support, { x, y: foot + 2.8 }).length) return;
    const ahead = x + direction * (RADIUS + 6);
    let encountered = false;
    for (let rise = 3; rise <= 45; rise += 2) {
      if (Query.point(support, { x: ahead, y: foot - rise }).length) {
        encountered = true;
      } else if (encountered) {
        Body.setVelocity(milo, {
          x: milo.velocity.x,
          y: -Math.sqrt(0.57 * (rise + 13)),
        });
        stepCooldown = 12;
        return;
      }
    }
  }

  function tick() {
    ticks++;
    stepCooldown = Math.max(0, stepCooldown - 1);
    const direction = left && !right ? -1 : 1;
    facing = direction;
    tryStep(direction);
    Body.setVelocity(milo, { x: direction * 2.65, y: milo.velocity.y });
    Engine.update(engine, TICK);
    if (milo.position.x >= GOAL && milo.position.y + RADIUS <= FLOOR + 4) {
      finish(true, 'Milo reached the flag.');
    } else if (milo.position.y >= 410 || milo.position.x < -25) {
      finish(false, 'Milo fell into the river.');
    } else if (ticks >= 60 * 30) {
      finish(false, 'Milo ran out of time to reach the flag.');
    } else {
      if (Math.abs(milo.position.x - lastProgress) > 4) {
        lastProgress = milo.position.x;
        still = 0;
      } else still++;
      if (still > 150) finish(false, 'Milo could not climb past this object.');
    }
  }

  function animate(time) {
    if (mode !== 'running' || destroyed) return;
    accumulator += Math.min(time - previousTime, TICK * 6);
    previousTime = time;
    while (accumulator >= TICK && mode === 'running') {
      accumulator -= TICK;
      tick();
    }
    paint();
    if (mode === 'running') request = requestAnimationFrame(animate);
  }

  function run() {
    if (destroyed || pending || mode !== 'build') return false;
    mode = 'running';
    drag = null;
    previousTime = performance.now();
    accumulator = 0;
    container.focus({ preventScroll: true });
    paint();
    request = requestAnimationFrame(animate);
    return true;
  }

  function point(e) {
    const ctm = scene.root.getScreenCTM();
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
  }

  const controller = new AbortController();
  const listen = (target, name, cb) =>
    target.addEventListener(name, cb, { signal: controller.signal });
  listen(scene.prop, 'pointerdown', (e) => {
    if (!module || mode !== 'build' || !e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    container.focus({ preventScroll: true });
    const p = point(e);
    drag = {
      id: e.pointerId,
      x: module.body.position.x - p.x,
      y: module.body.position.y - p.y,
    };
    scene.prop.style.cursor = 'grabbing';
    scene.prop.setPointerCapture(e.pointerId);
  });
  listen(scene.prop, 'pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    const p = point(e);
    moveTo(p.x + drag.x, p.y + drag.y);
  });
  const endDrag = () => {
    drag = null;
    scene.prop.style.cursor = 'grab';
  };
  listen(scene.prop, 'lostpointercapture', endDrag);
  listen(scene.prop, 'pointerup', endDrag);
  listen(scene.prop, 'pointercancel', endDrag);

  function setColliderVisible(visible) {
    colliderVisible = Boolean(visible);
    if (!colliderVisible) scene.overlay.replaceChildren();
    paint();
  }
  listen(container, 'keydown', (e) => {
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (key === 'c' && !e.repeat) {
      setColliderVisible(!colliderVisible);
      return;
    }
    if (
      ![
        'arrowleft',
        'arrowright',
        'arrowup',
        'arrowdown',
        'a',
        'd',
        'q',
        'e',
      ].includes(key)
    )
      return;
    e.preventDefault();
    if (mode === 'running') {
      if (key === 'arrowleft' || key === 'a') left = true;
      if (key === 'arrowright' || key === 'd') right = true;
      return;
    }
    if (!module || mode !== 'build') return;
    if (key === 'q' || key === 'e') {
      rotate(key === 'q' ? -10 : 10);
      return;
    }
    const step = e.shiftKey ? 1 : 8;
    const dx = ['a', 'arrowleft'].includes(key)
      ? -step
      : ['d', 'arrowright'].includes(key)
        ? step
        : 0;
    const dy = key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0;
    moveTo(module.body.position.x + dx, module.body.position.y + dy);
  });
  listen(container, 'keyup', (e) => {
    if (['arrowleft', 'a'].includes(e.key.toLowerCase())) left = false;
    if (['arrowright', 'd'].includes(e.key.toLowerCase())) right = false;
  });
  listen(container, 'blur', () => {
    left = false;
    right = false;
  });

  function destroy() {
    destroyed = true;
    loadId++;
    cancelAnimationFrame(request);
    controller.abort();
    if (module) URL.revokeObjectURL(module.url);
    Composite.clear(engine.world, false);
    Engine.clear(engine);
    scene.root.remove();
  }

  paint();
  return { place, rotate, run, reset, destroy, setColliderVisible };
}
