import berlinPoster from './berlin-poster.svg?url';
import { drawingControls } from './drawing-controls.js';
import { drawCourierBody } from './courier-animation.js';
import { drawFinishStandard } from './finish-standard.js';
import { equipKind, isTrampoline } from '../../shared/object-properties.js';
import { lightKind } from '../../shared/light-kind.js';
import { mountAmbience } from './ambience.js';
import { caveLighting } from './lighting.js';
import Matter from 'matter-js';
import portrait from './milo-portrait.svg?raw';
import { makeModule } from './silhouette.js';
import { mountGameParticles } from './game-particles.js';
import { wardenEncounter } from './warden-encounter.js';
import { mountEquipment } from './equipment.js';
import { mountRift } from './rift.js';

const { Bodies, Body, Composite, Constraint, Engine, Query, Vertices } = Matter;
const landscape = new URL('./drowned-belfry.webp', import.meta.url).href;
const SVG = 'http://www.w3.org/2000/svg';
const FIX_HOLD_MS = 1000;
const COURIER_SCALE = 0.58;
const WIDTH = 960,
  HEIGHT = 480,
  FLOOR = 299;
const LEFT_EDGE = 360,
  RIGHT_EDGE = 608;
const START = 64,
  GOAL = 805,
  HALF_HEIGHT = 20,
  HALF_WIDTH = 9,
  RIFT_X = 260,
  RIFT_Y = 54,
  TICK = 1000 / 60;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const degrees = (rad) => (rad * 180) / Math.PI;
let sceneCount = 0;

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
    'display:block;width:100%;height:100%;background:#02040a;touch-action:none;user-select:none;overflow:hidden';
  root.append(
    svgNode('image', {
      href: landscape,
      x: 0,
      y: 0,
      width: WIDTH,
      height: HEIGHT,
    }),
  );
  mountAmbience(root, root.firstElementChild);
  root.append(svgNode('image', {
    href: berlinPoster, x: 409, y: 38, width: 166, height: 69,
    transform: 'rotate(-1.5 492 72)', 'pointer-events': 'none',
  }));
  const defs = svgNode('defs');
  const outlineId = 'piece-' + ++sceneCount;
  const outline = svgNode('filter', {
    id: outlineId,
    x: '-30%',
    y: '-70%',
    width: '160%',
    height: '240%',
    'color-interpolation-filters': 'sRGB',
  });
  outline.innerHTML =
    '<feMorphology in="SourceAlpha" operator="dilate" radius="1" result="edge"/><feFlood flood-color="#f4e4b0"/><feComposite in2="edge" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>';
  const inkId = 'cave-ink-' + sceneCount;
  const ink = svgNode('filter', { id: inkId, 'color-interpolation-filters': 'sRGB' });
  // Retain each material's hue while nudging highlights toward parchment and shadows toward teal.
  ink.innerHTML = '<feColorMatrix type="matrix" values=".82 .11 .04 0 .035  .06 .82 .07 0 .043  .04 .13 .73 0 .052  0 0 0 1 0"/>';
  const arrivalStyle = svgNode('style');
  arrivalStyle.textContent = `
    @media (prefers-reduced-motion:no-preference) {
      [data-role="object"][data-arriving] .piece-arrival {animation:piece-arrival .46s ease-out}
      @keyframes piece-arrival {
        from {filter:sepia(.84) saturate(1.48) brightness(1.24)}
        to {filter:sepia(0) saturate(1) brightness(1)}
      }
    }`;
  defs.append(outline, ink, arrivalStyle);
  root.append(defs);
  const rift = mountRift(root, svgNode, sceneCount);
  const shadow = svgNode('ellipse', {
    cy: FLOOR + 1,
    rx: 10,
    ry: 3,
    fill: '#0a1723',
    opacity: '.57',
  });
  const walker = svgNode('g', {
    'data-role': 'milo',
    'pointer-events': 'none',
  });
  const body = svgNode('g', { 'data-role': 'courier-body' });
  const paintBody = drawCourierBody(body);
  walker.append(body);
  const head = document.importNode(
    new DOMParser().parseFromString(portrait, 'image/svg+xml').documentElement,
    true,
  );
  for (const [key, value] of Object.entries({
    x: -25,
    y: -81,
    width: 54,
    height: 48,
    overflow: 'visible',
  }))
    head.setAttribute(key, value);
  walker.append(head);
  const figure = svgNode('g');
  figure.append(...walker.childNodes);
  const bounce = svgNode('g');
  bounce.append(figure);
  walker.append(bounce);
  const effects = svgNode('g', { 'pointer-events': 'none' });
  const dust = svgNode('g', {
    'data-role': 'particles',
    'pointer-events': 'none',
    opacity: 0.83,
  });
  const flag = svgNode('g', {
    'data-role': 'finish-flag',
    transform: `translate(${GOAL} ${FLOOR})`,
  });
  const paintStandard = drawFinishStandard(flag, sceneCount);
  const pieces = svgNode('g', { 'data-role': 'pieces' });
  root.append(flag, shadow, pieces, walker, effects);
  const particles = mountGameParticles(defs, dust, svgNode, sceneCount);
  const lighting = caveLighting(root, defs, svgNode, sceneCount, rift.stoneClip);
  root.insertBefore(dust, root.querySelector('[data-role="cave-darkness"]'));
  container.append(root);
  return {
    root,
    rift,
    lighting,
    particles,
    pieces,
    outlineId,
    inkId,
    shadow,
    walker,
    head,
    headViews: Object.fromEntries([...head.querySelectorAll('[data-gaze]')].map(pose => [
      pose.dataset.gaze,
      { pose, near: pose.querySelector('[data-plume=near]'), far: pose.querySelector('[data-plume=far]') },
    ])),
    figure,
    bounce,
    effects,
    flag,
    paintStandard,
    paintBody,
  };
}

function createPieceView(inkId) {
  const prop = svgNode('g', { 'data-role': 'object' });
  prop.setAttribute('pointer-events', 'none');
  const selection = svgNode('g');
  const arrival = svgNode('g', { class: 'piece-arrival' });
  const art = svgNode('image', { filter: `url(#${inkId})`, 'pointer-events': 'none' });
  arrival.append(art);
  selection.append(arrival);
  // A stable visual bounds marker includes transparent margins around thin pieces.
  const hit = svgNode('rect', { fill: 'transparent' });
  prop.append(hit, selection);
  return { prop, art, hit, selection };
}

// Measure the distance to visible material, including the edges of holes.
function closestSurface(piece, point, limit) {
  let best = null;
  for (const part of piece.parts) {
    const { min, max } = part.bounds;
    const dx = Math.max(min.x - point.x, 0, point.x - max.x);
    const dy = Math.max(min.y - point.y, 0, point.y - max.y);
    if (dx * dx + dy * dy > limit) continue;
    if (Vertices.contains(part.vertices, point))
      return { x: point.x, y: point.y, distance: 0 };
    for (let i = 0; i < part.vertices.length; i++) {
      const a = part.vertices[i],
        b = part.vertices[(i + 1) % part.vertices.length];
      const vx = b.x - a.x,
        vy = b.y - a.y;
      const t = clamp(
        ((point.x - a.x) * vx + (point.y - a.y) * vy) /
          (vx * vx + vy * vy || 1),
        0,
        1,
      );
      const x = a.x + t * vx,
        y = a.y + t * vy;
      const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
      if (distance <= limit) {
        best = { x, y, distance };
        limit = distance;
      }
    }
  }
  return best;
}

export function mountGame(
  container,
  { onResult = () => {}, onSelect = () => {}, onActivity = () => {}, onSound = () => {}, onArrival = () => {}, onDiscard = async () => true } = {},
) {
  const scene = createScene(container);
  const controls = drawingControls(container, scene.root, editSelection);
  let selected = null, drag = null, pinHold = null;
  let hoverPoint = null;
  let riftAnticipating = false;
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
  const solid = { isStatic: true, friction: 0.85 };
  const walls = [
    Bodies.rectangle(-21, HEIGHT / 2, 80, HEIGHT + 220, solid),
    Bodies.rectangle(WIDTH + 21, HEIGHT / 2, 80, HEIGHT + 220, solid),
    Bodies.rectangle(WIDTH / 2, -30, WIDTH, 106, solid),
    Bodies.rectangle(115, 30, 230, 30, solid),
    Bodies.rectangle(626, 30, 668, 30, solid),
  ];
  const goalContact = { isStatic: true, isSensor: true };
  const flagSensors = [
    Bodies.rectangle(GOAL + 11, FLOOR - 33, 30, 66, goalContact),
    Bodies.rectangle(GOAL + 39, FLOOR - 50, 34, 26, goalContact),
  ];
  const vesper = Bodies.rectangle(
    START,
    FLOOR - HALF_HEIGHT,
    HALF_WIDTH * 2,
    HALF_HEIGHT * 2,
    {
      label: 'Vesper',
      collisionFilter: { category: 0x0004 },
      chamfer: { radius: 8 },
      density: 0.00045,
      friction: 0,
      frictionStatic: 0,
      restitution: 0,
      frictionAir: 0.003,
    },
  );
  Body.setInertia(vesper, Infinity);
  Composite.add(engine.world, [...banks, ...walls, vesper]);
  const pieces = new Map();
  const pending = new Map();
  const byBody = new Map();
  const used = new Set();
  const directions = new Set();
  const moves = { left: new Set(), right: new Set() };
  let nearby = null,
    carried = null;
  let ticks = 0,
    facing = 1,
    lastSupport = null,
    coyote = 0,
    jumpBuffer = 0;
  let respawnTicks = 0,
    riftExitTick = -Infinity,
    won = false,
    lastUsed = null,
    destroyed = false;
  let frame = 0,
    previousTime = performance.now(),
    accumulator = 0;
  const spawnQueue = [];
  const { burst, gesture } = scene.particles;
  let expression = 'idle';
  let gaze = 0;
  let lastHeadView, visualFacing = 1;
  let listeningWeight = 0,
    speakingWeight = 0;
  let lastFootlightPose = '';
  let stepDistance = 0;
  let stride = 0,
    wingFlow = 0,
    scarfFlow = 0,
    takeoffTick = -100;

  let squash = 0,
    previousDirection = 0,
    wallTick = -40;

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const warden = wardenEncounter(scene.root, svgNode, engine, FLOOR, container);
  let warned = false, flagContact = false;
  const equipment = mountEquipment({
    enemy: warden.body,
    onEnemyHit(_kind, side) {
      if (warden.takeHit(side || Math.sign(warden.body.position.x - vesper.position.x))) {
        burst(warden.body.position.x, FLOOR - 18, 16, ['#e9b377', '#99869b'], .91, 0, 'spark');
        onActivity('warden-defeated');
      }
    },
    root: scene.root, container, node: svgNode, hero: vesper, held: () => carried, facing: () => facing, reduced: motion, burst,
    wandGlow: scene.lighting.wandGlow, onSound,
    isDrawing: (body) => byBody.has(body),
    solids: () => Composite.allBodies(engine.world),
    throwHeld: placeCarried,
  });

  function paint() {
    warden.paint(motion.matches);
    const { x, y } = vesper.position;
    const feet = y + HALF_HEIGHT;
    const footlightPose = `translate(${x.toFixed(1)} ${y.toFixed(1)})`;
    if (lastFootlightPose !== footlightPose) {
      scene.lighting.footlight.setAttribute('transform', footlightPose);
      lastFootlightPose = footlightPose;
    }
    const worried = respawnTicks > 0 || feet > FLOOR + 8;
    const celebration = won && x >= GOAL - 12;
    const moving = directions.size && Math.abs(vesper.velocity.x) > 0.3;
    const inAir = !coyote && !respawnTicks;
    const running = moving && !inAir;
    const animatePose = !motion.matches;
    const walk = animatePose && running ? Math.sin(stride) : 0;
    const breathing =
      animatePose && !moving && !inAir ? Math.sin(ticks * 0.048) : 0;
    const descent = inAir ? clamp((vesper.velocity.y + 2.7) / 5.4, 0, 1) : 0;
    const launchAge = ticks - takeoffTick;
    const reach = descent;
    const lean = worried
      ? -10
      : inAir
        ? 6 - descent * 10
        : running
          ? carried
            ? -3
            : 6
          : 0;
    if (Math.abs(gaze) > .05) visualFacing = Math.sign(gaze);
    scene.walker.setAttribute(
      'transform',
      `translate(${x} ${feet}) scale(${visualFacing} 1) rotate(${animatePose && !carried ? lean * Math.abs(gaze) : 0})`,
    );
    // Unwind the compression from the feet as Vesper pushes off.
    const stretch = animatePose && !carried
      ? squash + Math.max(0, 0.28 - launchAge * 0.07)
      : 0;
    const strideLift = running && animatePose && !carried ? -Math.abs(walk) * 1.1 : 0;
    const emergence = animatePose ? clamp((ticks - riftExitTick) / 13, 0, 1) : 1;
    const scale = COURIER_SCALE * (.3 + .7 * emergence);
    scene.figure.setAttribute(
      'transform',
      `translate(0 ${strideLift - (1 - emergence) * HALF_HEIGHT * 2}) scale(${scale * (1 + stretch)} ${scale * (1 - stretch)})`,
    );
    scene.paintStandard(ticks, motion.matches);
    const syllable =
      animatePose && speakingWeight
        ? speakingWeight *
          (Math.sin(ticks * 0.32) * 0.8 + Math.sin(ticks * 0.19) * 0.25)
        : 0;
    let palm = null;
    if (carried) {
      const { grip, body, scale } = carried;
      let contact = { x: body.position.x + grip.contactX * scale, y: body.position.y + grip.contactY * scale };
      // Grasp the nearby contour beside the shoulder if terrain blocks the ideal grip.
      if (Math.hypot(contact.x - x, contact.y - (feet - 21)) > 28) {
        const shoulder = { x: x + grip.side * HALF_WIDTH, y: feet - 21 };
        contact = closestSurface(carried, shoulder, 28 ** 2) ?? contact;
      }
      palm = { x: (contact.x - x) / COURIER_SCALE, y: (contact.y - feet) / COURIER_SCALE };
    }
    scene.paintBody({
      ticks, gaze, stride, breathing, descent, inAir, running, palm,
      reduced: !animatePose, visualFacing, wingFlow, scarfFlow,
      celebration, worried, listening: listeningWeight, syllable,
    });
    const headAngle =
      breathing * 1.4 -
      walk * 3.2 +
      reach * 4 +
      (-10 * listeningWeight + 2 * speakingWeight) +
      syllable * 2;
    scene.head.setAttribute(
      'transform',
      `translate(0 ${breathing * 0.7 - Math.abs(walk) * 1.3 + syllable * 0.8}) rotate(${headAngle} 0 -39)`,
    );
    // Turn through the front drawing even when the body reverses immediately.
    const magnitude = Math.abs(gaze);
    const view = magnitude < .22 ? 'front' : magnitude < .70 ? 'quarter' : 'profile';
    if (view !== lastHeadView) {
      if (lastHeadView) scene.headViews[lastHeadView].pose.setAttribute('display', 'none');
      else scene.headViews.profile.pose.setAttribute('display', 'none');
      scene.headViews[view].pose.setAttribute('display', 'inline');
      lastHeadView = view;
    }
    const activePose = scene.headViews[view];
    activePose.near.setAttribute(
      'transform',
      `rotate(${14 * listeningWeight + syllable * 5 - scarfFlow * 0.19} 34 34)`,
    );
    activePose.far.setAttribute(
      'transform',
      `rotate(${25 * listeningWeight + syllable * 2.5 - wingFlow * 0.16} 46 32)`,
    );
    scene.shadow.setAttribute('cx', x);
    scene.shadow.setAttribute(
      'visibility',
      !respawnTicks && (x < LEFT_EDGE || x > RIGHT_EDGE) && feet < FLOOR + 10
        ? 'visible'
        : 'hidden',
    );
    for (const piece of pieces.values()) paintPiece(piece);
    if (drag?.marker) {
      const grip = dragOffset();
      drag.marker.setAttribute('cx', drag.piece.body.position.x + grip.x);
      drag.marker.setAttribute('cy', drag.piece.body.position.y + grip.y);
    }
    if (pinHold && !pinHold.complete)
      controls.pinState(selected.fixed, clamp((performance.now() - pinHold.start) / FIX_HOLD_MS, 0, 1));
    if (selected) controls.anchor(selected.body.bounds);
  }

  function setExpression(state) {
    if (
      expression === state ||
      !['idle', 'listening', 'speaking'].includes(state) ||
      destroyed
    )
      return;
    expression = state;
    if (motion.matches) {
      listeningWeight = Number(expression === 'listening');
      speakingWeight = Number(expression === 'speaking');
    }
    container.dataset.expression = state;
    paint();
  }

  function paintPiece(piece) {
    const { position, angle } = piece.body;
    let pose = `translate(${position.x} ${position.y}) rotate(${degrees(angle)}) scale(${piece.scale})`;
    if (piece.emerging) {
      const progress = clamp((ticks - piece.releaseTick) / 17, 0, 1);
      if (progress < 1) {
        const { x, y, width, height } = piece.bounds;
        const initialScale = Math.min(piece.scale, 16 / Math.max(width, height));
        const scale = initialScale + (piece.scale - initialScale) * progress;
        const depth = 1 - progress;
        const centerX = x + width / 2;
        const centerY = y + height / 2;
        const drawX = position.x + depth * (RIFT_X - position.x - centerX * scale);
        const drawY = position.y + depth * (40 - piece.releaseY - centerY * scale);
        pose = `translate(${drawX} ${drawY}) rotate(${degrees(angle)}) scale(${scale})`;
      } else {
        piece.emerging = false;
      }
    }
    if (piece.pose !== pose || piece.lastBeam !== piece.reverseBeam) {
      piece.view.prop.setAttribute('transform', pose);
      piece.light?.pose(pose, angle, piece.reverseBeam);
      piece.lastBeam = piece.reverseBeam;
      piece.pose = pose;
    }
  }

  function updateOutline(piece, pointedPiece = piece?.fixed && hoverPoint ? hitAt(hoverPoint)?.piece : null) {
    if (!piece) return;
    const selectedCue = piece === selected && (!piece.fixed || pointedPiece === piece);
    const outlined = piece !== carried && (selectedCue || (piece === nearby && !piece.fixed));
    const filter = outlined ? `url(#${scene.outlineId})` : 'none';
    if (piece.view.selection.getAttribute('filter') !== filter)
      piece.view.selection.setAttribute('filter', filter);
  }

  function showNearby(piece) {
    if (nearby === piece) return;
    const previous = nearby;
    nearby = piece;
    updateOutline(previous);
    updateOutline(nearby);
    container.dataset.nearby = piece?.view.prop.dataset.objectId ?? '';
  }

  function neutral(body, position, angle = 0) {
    Body.setPosition(body, position);
    Body.setAngle(body, angle);
    Body.setVelocity(body, { x: 0, y: 0 });
    Body.setAngularVelocity(body, 0);
    body.force.x = body.force.y = body.torque = 0;
    body.positionImpulse.x = body.positionImpulse.y = 0;
    body.constraintImpulse.x = body.constraintImpulse.y = body.constraintImpulse.angle = 0;
  }

  function queueAtRift(piece) {
    if (piece.queued || piece.fixed) return;
    if (selected === piece) selectPiece(null);
    Composite.remove(engine.world, piece.body);
    piece.queued = true;
    piece.view.prop.removeAttribute('data-arriving');
    piece.light?.visible(false);
    piece.view.prop.setAttribute('visibility', 'hidden');
    const { bounds } = piece;
    neutral(piece.body, {
      x: RIFT_X - (bounds.x + bounds.width / 2) * piece.scale,
      y: RIFT_Y + 1 - bounds.y * piece.scale,
    });
    spawnQueue.push(piece);
  }

  // A drawing fixed across the rift remains solid on respawn. First search the
  // same column immediately below it, then adjacent columns if it seals the shaft.
  function clearFixedExit(body, parts) {
    const fixed = [...pieces.values()].filter(piece => piece.fixed).map(piece => piece.body);
    const overlaps = solids => parts.some(part => Query.collides(part, solids).length);
    if (!fixed.length || !overlaps(fixed)) return true;
    const origin = { ...body.position };
    const ceiling = body.bounds.min.y - origin.y;
    const bottom = body.bounds.max.y - origin.y;
    const left = body.bounds.min.x - origin.x, right = body.bounds.max.x - origin.x;
    const solids = [...fixed, ...banks, ...walls];
    for (let offset = 0; offset < WIDTH; offset += 28) {
      for (const x of offset ? [origin.x - offset, origin.x + offset] : [origin.x]) {
        if (x + left < 19 || x + right > WIDTH - 19) continue;
        for (let y = origin.y; y + bottom < FLOOR; y += 4) {
          if (y + ceiling < 23) continue;
          Body.setPosition(body, { x, y });
          if (!overlaps(solids)) return true;
        }
      }
    }
    Body.setPosition(body, origin);
    return false;
  }

  function revealRift() {
    scene.rift.open();
    if (!motion.matches) {
      const aperture = scene.lighting.riftLight;
      aperture.animate([{ opacity: .9 }, { opacity: 0 }], { duration: 1060, easing: 'ease-out' });
    }
  }

  function openRift() {
    const piece = spawnQueue[0];
    if (!piece) return;
    if (!clearFixedExit(piece.body, piece.parts)) return;
    const others = Composite.allBodies(engine.world);
    if (piece.parts.some((part) => Query.collides(part, others).length)) return;
    spawnQueue.shift();
    piece.queued = false;
    piece.view.prop.setAttribute('data-arriving', '');
    piece.emerging = !motion.matches;
    piece.releaseTick = ticks;
    piece.releaseY = piece.body.position.y;
    piece.light?.visible(true);
    piece.previousFall = 0;
    piece.view.prop.setAttribute('visibility', 'visible');
    Composite.add(engine.world, piece.body);
    paintPiece(piece);
    if (!piece.hasArrived) {
      piece.hasArrived = true;
      onArrival(piece.asset);
    }
    onSound('summon');
    revealRift();
    burst(
      RIFT_X,
      RIFT_Y,
      8,
      ['#ffc484', '#d79259', '#eabd87'],
      0.64,
      0,
      'rift',
    );
  }

  async function addPiece(asset, key) {
    const piece = await makeModule(asset);
    if (destroyed) {
      URL.revokeObjectURL(piece.url);
      return false;
    }
    piece.asset = asset;
    piece.scale = 1;
    piece.fixed = false;
    piece.spring = isTrampoline(asset);
    piece.equipKind = equipKind(asset);
    piece.parts =
      piece.body.parts.length > 1
        ? piece.body.parts.slice(1)
        : piece.body.parts;
    piece.view = createPieceView(scene.inkId);
    piece.lightKind = piece.wandGrip ? 'wand' : lightKind(asset);
    if (piece.lightKind !== 'none')
      piece.light = scene.lighting.attach(piece.lightKind, piece.bounds, piece.wandGrip);
    piece.body.label = asset.name || 'Imagined object';
    const { view, bounds, origin } = piece;
    view.prop.dataset.carried = 'false';
    view.prop.dataset.fixed = 'false';
    view.prop.dataset.objectId = String(asset.id ?? piece.body.id);
    view.prop.setAttribute('aria-label', piece.body.label);
    view.art.setAttribute('href', piece.url);
    for (const [key, value] of Object.entries({
      x: -origin.x,
      y: -origin.y,
      width: piece.width,
      height: piece.height,
    })) {
      view.art.setAttribute(key, value);
    }
    for (const [key, value] of Object.entries({
      x: bounds.x - 7,
      y: bounds.y - 7,
      width: bounds.width + 14,
      height: bounds.height + 14,
    })) {
      view.hit.setAttribute(key, value);
    }
    pieces.set(key, piece);
    byBody.set(piece.body, piece);
    scene.pieces.append(view.prop);
    queueAtRift(piece);
    openRift();
    container.dataset.geometry = piece.geometry;
    container.dataset.colliderParts = String(piece.parts.length);
    container.dataset.objectCount = String(pieces.size);
    return true;
  }

  async function place(asset) {
    if (destroyed) return false;
    const key = asset.id ?? asset;
    if (pieces.has(key)) return true;
    if (!pending.has(key))
      pending.set(
        key,
        addPiece(asset, key).finally(() => pending.delete(key)),
      );
    return pending.get(key);
  }

  function hand() {
    return { x: vesper.position.x + facing * 12, y: vesper.position.y + 3 };
  }

  function reachable() {
    const point = hand();
    let nearest = null,
      distance = 39 * 39;
    for (const piece of pieces.values()) {
      if (piece.fixed || piece.queued || piece.discarding || piece.equipKind === 'none' || drag?.piece === piece) continue;
      const contact = closestSurface(piece, point, distance);
      if (contact && contact.distance < distance) {
        nearest = piece;
        distance = contact.distance;
      }
    }
    return nearest;
  }

  function carryObstacles(piece) {
    return Composite.allBodies(engine.world).filter((body) => body !== piece.body && !body.isSensor);
  }

  function overlapsSolid(piece, solids) {
    // Matter leaves a small resting contact after resolving a collision.
    return piece.parts.some((part) =>
      Query.collides(part, solids).some((hit) => hit.depth > 0.12));
  }

  function carryTarget(piece, scale) {
    const { side, nearEdge, contactY, bottom } = piece.grip;
    const palmY = vesper.position.y + (piece.equipKind === 'wand' ? -2 : 3);
    return {
      x: vesper.position.x + side * (HALF_WIDTH + 7) - nearEdge * scale,
      y: Math.min(palmY - contactY * scale,
        vesper.position.y + HALF_HEIGHT - 2 - bottom * scale),
    };
  }

  function moveHeld(piece, target, solids) {
    const { body } = piece;
    // Sweep short steps. A blocked axis still lets the drawing slide along
    // the surface on the other axis, including when first lifting it off a bank.
    for (const axis of ['y', 'x']) {
      const travel = clamp(target[axis] - body.position[axis], -12, 12);
      const steps = Math.ceil(Math.abs(travel) / 2);
      for (let i = 0; i < steps; i++) {
        const previous = { ...body.position };
        Body.setPosition(body, { ...previous, [axis]: previous[axis] + travel / steps });
        if (overlapsSolid(piece, solids)) {
          Body.setPosition(body, previous);
          break;
        }
      }
    }
  }

  function uprightGrip(piece) {
    if (piece.wandGrip) return piece.wandGrip;
    const { body, bounds, scale } = piece;
    const angle = body.angle;
    // The generator draws the hilt on the left. Earlier vertical drawings use the lower end.
    Body.setAngle(body, 0);
    const horizontal = bounds.width >= bounds.height;
    function pointAt(fraction) {
      const x = bounds.x + bounds.width * (horizontal ? fraction : .5);
      const y = bounds.y + bounds.height * (horizontal ? .5 : 1 - fraction);
      const contact = closestSurface(piece, { x: body.position.x + x * scale, y: body.position.y + y * scale }, Infinity);
      return { x: (contact.x - body.position.x) / scale, y: (contact.y - body.position.y) / scale };
    }
    const hilt = pointAt(.075), tip = pointAt(2);
    Body.setAngle(body, angle);
    return { hilt, tip };
  }

  function equipOnSide(piece, side, solids) {
    const { body, scale } = piece;
    const previous = { ...body.position }, angle = body.angle, grip = piece.grip;
    const upright = grip.weapon;
    const tilts = upright ? [Math.PI / 18, 0] : [0];
    for (const tilt of tilts) {
      let contact;
      if (upright) {
        const { hilt, tip } = upright;
        Body.setAngle(body, -Math.PI / 2 + side * tilt - Math.atan2(tip.y - hilt.y, tip.x - hilt.x));
        const c = Math.cos(body.angle), s = Math.sin(body.angle);
        contact = { x: hilt.x * c - hilt.y * s, y: hilt.x * s + hilt.y * c };
      } else {
        const edge = side > 0 ? body.bounds.min.x : body.bounds.max.x;
        const point = closestSurface(piece, { x: edge - side * 2, y: hand().y }, Infinity);
        contact = { x: (point.x - body.position.x) / scale, y: (point.y - body.position.y) / scale };
      }
      const nearX = side > 0 ? body.bounds.min.x : body.bounds.max.x;
      piece.grip = {
        weapon: upright, side,
        nearEdge: (nearX - body.position.x) / scale,
        contactX: contact.x, contactY: contact.y,
        bottom: (body.bounds.max.y - body.position.y) / scale,
      };
      const target = carryTarget(piece, scale);
      Body.setPosition(body, target);
      const palm = { x: target.x + contact.x * scale, y: target.y + contact.y * scale };
      if (!overlapsSolid(piece, solids) &&
          !Query.ray(solids.filter(solid => solid !== vesper), vesper.position, palm, 1).length) return true;
      Body.setPosition(body, previous);
    }
    Body.setAngle(body, angle);
    piece.grip = grip;
    return false;
  }

  function holdAtHand() {
    const piece = carried;
    const solids = carryObstacles(piece);
    if (piece.grip.side !== facing) equipOnSide(piece, facing, solids);
    const target = carryTarget(piece, piece.scale);
    moveHeld(piece, target, solids);
    if (piece.lightKind === 'flashlight') {
      piece.reverseBeam = Math.cos(piece.body.angle) * facing < 0;
    }
    const palm = { x: vesper.position.x + piece.grip.side * 12, y: vesper.position.y + 3 };
    if (Math.hypot(target.x - piece.body.position.x, target.y - piece.body.position.y) > 65 &&
        !closestSurface(piece, palm, 65 ** 2)) {
      placeCarried();
    }
  }

  function pickUp(piece) {
    if (piece.fixed || piece.discarding) return;
    const { body } = piece;
    const palm = hand();
    if (!closestSurface(piece, palm, 39 * 39)) return;
    selectPiece(null);
    const previousGrip = piece.grip;
    piece.grip = { weapon: ['sword', 'wand'].includes(piece.equipKind) ? uprightGrip(piece) : null };
    if (!equipOnSide(piece, facing, carryObstacles(piece))) {
      piece.grip = previousGrip;
      return;
    }
    neutral(body, { ...body.position }, body.angle);
    Body.setStatic(body, true);
    piece.emerging = false;
    carried = piece;
    if (lastSupport === body) {
      lastSupport = null;
      coyote = 0;
    }
    showNearby(null);
    updateOutline(piece);
    piece.view.prop.dataset.carried = 'true';
    container.dataset.carried = piece.view.prop.dataset.objectId;
    holdAtHand();
    if (!carried) return;
    paintPiece(piece);
    onSelect(piece.asset);
    burst(
      palm.x,
      palm.y,
      5,
      ['#efd39a', '#9ec9b4', '#fff0ca'],
      0.48,
      facing * 0.3,
      'spark',
    );
    onActivity('grab');
  }

  function placeCarried() {
    if (!carried) return;
    const piece = carried;
    const { body } = piece;
    Body.setStatic(body, false);
    neutral(body, { ...body.position }, body.angle);
    carried = null;
    updateOutline(piece);
    piece.view.prop.dataset.carried = 'false';
    container.dataset.carried = '';
    paintPiece(piece);
    const palm = hand();
    burst(
      palm.x,
      palm.y,
      3,
      ['#cfa86c', '#97b4a3'],
      0.45,
      facing * 0.52,
      'silk',
    );
    onActivity('release');
  }

  async function discardPiece(piece) {
    if (!piece || piece.discarding) return;
    piece.discarding = true;
    if (pinHold?.piece === piece) endPinHold();
    try {
      if (!await onDiscard(piece.asset) || destroyed) return;
      if (carried === piece) {
        carried = null;
        container.dataset.carried = '';
      }
      if (selected === piece) selectPiece(null);
      if (nearby === piece) showNearby(null);
      if (lastSupport === piece.body) lastSupport = null;
      used.delete(piece.asset.id);
      if (lastUsed === piece) lastUsed = pieces.get([...used].at(-1)) ?? null;
      const queued = spawnQueue.indexOf(piece);
      if (queued >= 0) spawnQueue.splice(queued, 1);
      Composite.remove(engine.world, piece.body);
      byBody.delete(piece.body);
      pieces.delete(piece.asset.id ?? piece.asset);
      piece.view.prop.remove();
      piece.light?.remove();
      URL.revokeObjectURL(piece.url);
      container.dataset.objectCount = String(pieces.size);
    } finally {
      piece.discarding = false;
    }
  }

  function dragOffset() {
    const { piece, local } = drag;
    const { body, scale } = piece;
    const c = Math.cos(body.angle), s = Math.sin(body.angle);
    return { x: scale * (c * local.x - s * local.y), y: scale * (s * local.x + c * local.y) };
  }

  function updateDragPin() {
    if (!drag || (!drag.started && ticks - drag.pressedAt < 9)) return;
    const { piece, target, contactOffset } = drag;
    const { body } = piece;
    // Reconstruct the material point from its original local coordinates after
    // every rotation. Matter expects this offset in the world axes.
    const offset = dragOffset();
    const material = { x: body.position.x + offset.x, y: body.position.y + offset.y };
    if (!drag.constraint) {
      drag.constraint = Constraint.create({
        bodyB: body, pointB: offset, pointA: { ...material },
        length: 0, stiffness: .6, damping: .36, angularStiffness: .55,
      });
      Composite.add(engine.world, drag.constraint);
      drag.marker = svgNode('circle', {
        r: 2.4, fill: '#f2db9e', stroke: '#353d37', 'stroke-width': 1, 'pointer-events': 'none',
        'data-role': 'drag-pivot',
      });
      scene.root.append(drag.marker);
      scene.root.style.cursor = 'grabbing';
    }
    const pin = drag.constraint;
    // A hand resists spin while the material point can still swing under gravity.
    const spin = Body.getAngularVelocity(body);
    Body.setAngularVelocity(body, spin * .99 / (1 + 1.6 * Math.abs(spin)));
    pin.pointB = offset;
    pin.angleB = body.angle;
    // Limit spring stretch at every physics substep, including against a wall.
    // The cursor can move arbitrarily far between input events.
    const dx = target.x + contactOffset.x - material.x;
    const dy = target.y + contactOffset.y - material.y;
    const fraction = Math.min(1, 5 / (Math.hypot(dx, dy) || 1));
    pin.pointA.x = material.x + dx * fraction;
    pin.pointA.y = material.y + dy * fraction;
  }

  function endDrag() {
    if (!drag) return;
    const { constraint, pointerId, marker, piece } = drag;
    drag = null;
    if (constraint) {
      Composite.remove(engine.world, constraint);
      // Release real motion, without reapplying the spring's cached correction.
      const impulse = piece.body.constraintImpulse;
      impulse.x = impulse.y = impulse.angle = 0;
    }
    marker?.remove();
    if (scene.root.hasPointerCapture(pointerId)) scene.root.releasePointerCapture(pointerId);
    scene.root.style.cursor = '';
  }

  function resolvePinContacts() {
    if (!drag?.constraint) return;
    const { piece } = drag;
    const solids = carryObstacles(piece).flatMap(body =>
      body.parts.length > 1 ? body.parts.slice(1) : [body]);
    // Matter solves the pin once more after its collision pass. Remove that
    // last fraction of overlap so a sustained pull cannot bury a thin drawing.
    for (let pass = 0; pass < 3; pass++) {
      let deepest;
      for (const part of piece.parts) {
        for (const hit of Query.collides(part, solids)) {
          if (hit.depth > .07 && (!deepest || hit.depth > deepest.depth)) deepest = hit;
        }
      }
      if (!deepest) break;
      const sign = deepest.parentA === piece.body ? 1 : -1;
      Body.translate(piece.body, {
        x: sign * deepest.penetration.x, y: sign * deepest.penetration.y,
      });
    }
  }

  function selectPiece(piece) {
    if (selected === piece) return;
    endPinHold();
    endDrag();
    const old = selected;
    selected = piece;
    onActivity('selection-changed');
    if (old) {
      old.view.prop.dataset.selected = 'false';
      updateOutline(old);
    }
    if (piece) {
      piece.view.prop.dataset.selected = 'true';
      updateOutline(piece);
      onSelect(piece.asset);
    }
    container.dataset.selected = piece?.view.prop.dataset.objectId ?? '';
    controls.pinState(Boolean(piece?.fixed), 0);
    controls.anchor(piece?.body.bounds);
  }

  function endPinHold(source) {
    if (!pinHold || (source && pinHold.source !== source)) return;
    clearTimeout(pinHold.timer);
    pinHold = null;
    controls.pinState(Boolean(selected?.fixed), 0);
  }

  function startPinHold(source) {
    const piece = selected;
    if (pinHold || !piece || piece.queued || piece.discarding || destroyed) return;
    const hold = { piece, source, start: performance.now(), complete: false };
    pinHold = hold;
    hold.timer = setTimeout(() => {
      if (pinHold !== hold || selected !== piece || piece.discarding || destroyed || document.hidden) return;
      if (drag?.piece === piece) endDrag();
      const { body } = piece;
      piece.fixed = !piece.fixed;
      neutral(body, { ...body.position }, body.angle);
      Body.setStatic(body, piece.fixed);
      piece.previousFall = 0;
      piece.view.prop.dataset.fixed = String(piece.fixed);
      if (piece.fixed && nearby === piece) showNearby(null);
      updateOutline(piece);
      hold.complete = true;
      controls.pinState(piece.fixed, 0);
      onActivity(piece.fixed ? 'drawing-fixed' : 'drawing-released');
    }, FIX_HOLD_MS);
  }

  function editSelection(action) {
    if (action === 'pin-end') return endPinHold('touch-control');
    if (action === 'pin-start') startPinHold('touch-control');
  }

  function equipNearby() {
    if (carried || respawnTicks || destroyed) return;
    const piece = reachable();
    if (piece) pickUp(piece);
  }

  function toggleEquipment() {
    if (carried) placeCarried();
    else equipNearby();
  }

  function setMove(direction, pressed, source = 'touch') {
    const sources = moves[direction];
    if (!sources) return;
    if (pressed) sources.add(source);
    else sources.delete(source);
    if (sources.size && !directions.has(direction)) {
      directions.add(direction);
      onActivity('move');
    } else if (!sources.size) directions.delete(direction);
  }

  function releaseControls() {
    clearHover();
    endPinHold();
    endDrag();
    directions.clear();
    moves.left.clear();
    moves.right.clear();
    jumpBuffer = 0;
  }

  function clearControls() {
    selectPiece(null);
    releaseControls();
  }

  function jump() {
    if (respawnTicks) return false;
    jumpBuffer = 7;
    onActivity('jump');
    return true;
  }

  function clearTraversal() {
    won = false;
    used.clear();
    lastUsed = null;
    scene.effects.replaceChildren();
    scene.bounce.getAnimations().forEach((animation) => animation.cancel());
    delete container.dataset.outcome;
  }

  function reset() {
    equipment.reset();
    placeCarried();
    warden.rest();
    flagContact = false;
    clearControls();
    clearTraversal();
    respawnTicks = 0;
    coyote = jumpBuffer = 0;
    lastSupport = null;
    facing = 1;
    Body.setStatic(vesper, false);
    neutral(vesper, { x: RIFT_X, y: RIFT_Y + HALF_HEIGHT });
    clearFixedExit(vesper, [vesper]);
    // An object dragged across the mouth can return through the same queue
    // once Vesper clears it. Leave the rest of the player's bridge in place.
    for (const piece of pieces.values()) {
      if (!piece.fixed && !piece.queued && Query.collides(vesper, [piece.body]).length) queueAtRift(piece);
    }
    scene.walker.removeAttribute('visibility');
    scene.lighting.footlight.removeAttribute('visibility');
    riftExitTick = ticks;
    revealRift();
    burst(RIFT_X, RIFT_Y, 12, ['#ffc484', '#d79259', '#eabd87'], .8, 0, 'rift');
    Body.setVelocity(vesper, { x: 0, y: 2 });
    paint();
    onSound('respawn');
    onActivity('respawn');
  }

  function rememberSupport(body) {
    const piece = byBody.get(body);
    if (!piece?.asset.id || lastUsed === piece) return;
    used.delete(piece.asset.id);
    used.add(piece.asset.id);
    lastUsed = piece;
  }

  function grounding() {
    // Matter orients a pair normal toward body A. Only upward contacts support a jump.
    for (const pair of engine.pairs.list) {
      if (!pair.isActive || pair.isSensor) continue;
      const { parentA, parentB, normal } = pair.collision;
      if (carried && (parentA === carried.body || parentB === carried.body)) continue;
      if (parentA === vesper && normal.y < -0.42) return parentB;
      if (parentB === vesper && normal.y > 0.42) return parentA;
    }
    return null;
  }

  function outcome(success, caught = false) {
    const reason = success
      ? 'Vesper reached the flag.'
      : caught ? 'The gate warden caught Vesper.' : 'Vesper fell into the abyss.';
    const hasDrawings = pieces.size > 0;
    container.dataset.outcome = success ? 'success' : 'failure';
    if (!success && vesper.position.y > FLOOR + 80) {
      burst(
        vesper.position.x,
        vesper.position.y,
        18,
        ['#a3a5ac', '#aa9388', '#766c80'],
        .85,
        0,
        'silk',
      );
    }
    if (success) {
      burst(
        GOAL + 13,
        FLOOR - 42,
        34,
        ['#ff9168', '#ffdc84', '#efe4bd', '#9ec6b7'],
        1.65,
        0,
        'spark',
      );
      if (!motion.matches && !carried) {
        scene.bounce.animate(
          [
            { transform: 'translateY(0)' },
            { transform: 'translateY(-15px) rotate(-4deg)' },
            { transform: 'translateY(0)' },
          ],
          { duration: 410, iterations: 2, easing: 'ease-out' },
        );
      }
      for (let i = 0; i < 15; i++) {
        const angle = (2 * Math.PI * i) / 15;
        const x = GOAL + Math.cos(angle) * (i % 2 ? 59 : 74);
        const y = FLOOR - 65 + Math.sin(angle) * 40;
        const confetti = scene.particles.stamp(
          i % 3 ? 'brass-chip' : 'brass-glint',
          ['#e9d6a2', '#aed1c4', '#cab5d6'][i % 3],
        );
        confetti.setAttribute(
          'transform',
          `translate(${x} ${y}) rotate(${i * 19}) scale(.7)`,
        );
        scene.effects.append(confetti);
        if (!motion.matches) {
          confetti.animate(
            [
              { translate: '0 -24px', opacity: 0 },
              { opacity: 1, offset: 0.2 },
              { translate: '0 0', opacity: 1 },
            ],
            { duration: 550 + i * 27, easing: 'ease-out' },
          );
        }
      }
    }
    onResult({
      success,
      caught,
      reason,
      hasDrawings,
      objectId: lastUsed?.asset.id ?? null,
      usedObjectIds: [...used],
    });
  }

  function stepSpeed(direction) {
    if (!direction || !coyote || Math.abs(vesper.velocity.y) > 1) return 0;
    const foot = vesper.position.y + HALF_HEIGHT;
    const x = vesper.position.x + direction * (HALF_WIDTH + 7);
    const bodies = [...pieces.values()]
      .filter((p) => !p.queued && p !== carried)
      .map((p) => p.body);
    let touched = false;
    for (let rise = 3; rise <= 43; rise += 2) {
      if (Query.point(bodies, { x, y: foot - rise }).length) touched = true;
      else if (touched) return -Math.sqrt(0.57 * (rise + 12));
    }
    return 0;
  }

  function tick() {
    ticks++;
    const expressionStep = motion.matches ? 1 : 0.23;
    listeningWeight +=
      (Number(expression === 'listening') - listeningWeight) * expressionStep;
    speakingWeight +=
      (Number(expression === 'speaking') - speakingWeight) * expressionStep;
    squash *= 0.79;
    scene.particles.advance();
    stride += Math.min(Math.abs(vesper.velocity.x), 4) * 0.095;
    if (motion.matches) {
      wingFlow = scarfFlow = 0;
    } else {
      const airborne = !coyote && Math.abs(vesper.velocity.y) > 0.8;
      const poised = carried ? -5 : 0;
      const wingTarget = airborne
        ? (vesper.velocity.y < 0 ? 28 : 15) + Math.sin(ticks * 0.31) * 5
        : previousDirection
          ? 11 + Math.sin(stride - 0.4) * 6 + poised
          : Math.sin(ticks * 0.055) * 2.2 + poised;
      wingFlow += (wingTarget - wingFlow) * 0.23;
      const scarfTarget = previousDirection
        ? 13 + wingFlow * 0.35 + Math.sin(stride - 0.9) * 7
        : wingFlow * 0.45 - 5;
      scarfFlow += (scarfTarget - scarfFlow) * 0.15;
    }
    openRift();
    const fallingSpeed = vesper.velocity.y;
    const startX = vesper.position.x;
    if (!respawnTicks) {
      const direction =
        Number(directions.has('right')) - Number(directions.has('left'));
      if (previousDirection && previousDirection !== direction && coyote) {
        burst(
          vesper.position.x,
          vesper.bounds.max.y,
          7,
          ['#9ba8a6', '#e6cfac', '#807a87'],
          0.74,
          -previousDirection,
        );
        squash = 0.13;
      }
      previousDirection = direction;
      if (direction) facing = direction;
      let vy = vesper.velocity.y;
      if (jumpBuffer && coyote) {
        onSound('jump');
        vy = byBody.get(lastSupport)?.spring ? -12 : -7.15;
        takeoffTick = ticks;
        squash = -0.17;
        burst(
          vesper.position.x,
          vesper.bounds.max.y,
          11,
          ['#aeb8af', '#f1dab1', '#8c8891'],
          0.86,
          -direction * 0.35,
        );
        burst(
          vesper.position.x - facing * 8,
          vesper.position.y - 2,
          4,
          ['#bee0c3', '#c7af79'],
          0.75,
          -direction * 0.9,
          'silk',
        );
        rememberSupport(lastSupport);
        coyote = jumpBuffer = 0;
      } else {
        const step = stepSpeed(direction);
        if (step) {
          vy = step;
          coyote = 0;
        }
      }
      Body.setVelocity(vesper, { x: direction * 3.25, y: vy });
    }
    // Shorter physics steps keep fast landings on thin SVG silhouettes stable.
    let support = null;
    for (let substep = 0; substep < 3; substep++) {
      updateDragPin();
      Engine.update(engine, TICK / 3);
      resolvePinContacts();
      support = grounding() || support;
    }
    // Resolve a weapon already in flight before the warden can claim this frame.
    if (!respawnTicks) equipment.tick(carried);
    if (respawnTicks) {
      if (--respawnTicks === 0) reset();
    } else {
      if (byBody.get(support)?.spring && fallingSpeed > 2.4 && !coyote) {
        onSound('jump');
        rememberSupport(support);
        Body.setVelocity(vesper, { x: vesper.velocity.x, y: -12 });
        takeoffTick = ticks;
        squash = .22;
        jumpBuffer = 0;
        gesture('impact-skirt', vesper.position.x, vesper.bounds.max.y, '#dfc78b', 1.1);
      } else if (support && vesper.velocity.y > -1.6) {
        if (fallingSpeed > 2.4 && coyote === 0) {
          onSound('land');
          squash = 0.22;
          gesture(
            'impact-skirt',
            vesper.position.x,
            vesper.bounds.max.y - 1,
            '#b4b39e',
            Math.min(1.12, fallingSpeed * 0.135),
          );
          burst(
            vesper.position.x,
            vesper.bounds.max.y,
            Math.min(17, Math.ceil(fallingSpeed * 2)),
            ['#b8bdac', '#d7d5bd', '#9ba2a9'],
            0.85,
          );
        } else if (directions.size && ticks % 8 === 0) {
          burst(
            vesper.position.x - facing * 4,
            vesper.bounds.max.y,
            2,
            ['#c3ba9c', '#87959b'],
            0.36,
            -facing * 0.6,
          );
        }
        if (previousDirection) {
          stepDistance += Math.abs(vesper.position.x - startX);
          if (stepDistance >= 35) { stepDistance %= 35; onSound('step'); }
        } else stepDistance = 0;
        lastSupport = support;
        coyote = 5;
        if (
          directions.size ||
          (vesper.position.x >= LEFT_EDGE && vesper.position.x <= RIGHT_EDGE)
        )
          rememberSupport(support);
      } else coyote = Math.max(0, coyote - 1);
      jumpBuffer = Math.max(0, jumpBuffer - 1);
      if (
        directions.size &&
        ticks - wallTick > 14 &&
        ((facing < 0 && vesper.bounds.min.x < 20) ||
          (facing > 0 && vesper.bounds.max.x > 940))
      ) {
        wallTick = ticks;
        burst(
          vesper.position.x + facing * HALF_WIDTH,
          vesper.position.y,
          6,
          ['#9eb2b0', '#d5ba94'],
          0.65,
          -facing,
        );
      }
      if (
        !support &&
        directions.size &&
        ticks % 7 === 0 &&
        Math.abs(vesper.velocity.y) > 1.5
      ) {
        burst(
          vesper.position.x - facing * 12,
          vesper.position.y,
          1,
          ['#b6ba91'],
          0.2,
          -facing * 0.7,
          'silk',
        );
      }
      if (!warned && !warden.defeated && vesper.position.x > RIGHT_EDGE - 50) {
        warned = onActivity('warden-near') !== false;
      }
      const atFlag = !won && vesper.position.x >= GOAL - 24 && Query.collides(vesper, flagSensors).length > 0;
      if (atFlag && !flagContact && !warden.defeated) onActivity('flag-guarded');
      flagContact = atFlag;
      const caught = warden.advance(vesper);
      if (caught || vesper.bounds.min.y > HEIGHT) {
        clearControls();
        placeCarried();
        equipment.reset();
        if (caught) burst(vesper.position.x, vesper.position.y, 14, ['#a5c8b6', '#fce0a1'], .85, 0, 'silk');
        scene.walker.setAttribute('visibility', 'hidden');
        scene.lighting.footlight.setAttribute('visibility', 'hidden');
        respawnTicks = 30;
        Body.setStatic(vesper, true);
        if (!won) outcome(false, caught);
      } else if (atFlag && warden.defeated) {
        won = true;
        outcome(true);
      } else if (
        won &&
        vesper.position.x < LEFT_EDGE - HALF_WIDTH &&
        support === banks[0]
      ) {
        clearTraversal();
      }
    }
    if (carried) holdAtHand();
    else if (!respawnTicks) {
      showNearby(reachable());
    }
    for (const piece of pieces.values()) {
      if (piece.queued || piece === carried) continue;
      const vy = piece.body.velocity.y;
      if (piece.previousFall > 2.4 && piece.previousFall - vy > 2.1) {
        if (piece.previousFall > 4)
          gesture(
            'impact-skirt',
            piece.body.position.x,
            piece.body.bounds.max.y - 1,
            '#b4ad94',
            Math.min(1.3, piece.previousFall * 0.15),
          );
        burst(
          piece.body.position.x,
          piece.body.bounds.max.y,
          Math.min(16, Math.ceil(piece.previousFall * 1.4)),
          ['#a3ad9e', '#e3c69a', '#918a84'],
          0.83,
        );
      }
      piece.previousFall = vy;
      const { min, max } = piece.body.bounds;
      if (
        piece !== carried &&
        (min.y > HEIGHT + 35 || max.y < 0 || min.x > WIDTH || max.x < 0)
      )
        queueAtRift(piece);
    }
    const striding = directions.size > 0 && Math.abs(vesper.velocity.x) > .3;
    const leaping = !coyote && !respawnTicks;
    const lookToward = striding ? Math.sign(vesper.velocity.x) : leaping ? facing : 0;
    gaze = motion.matches ? lookToward : gaze + clamp(lookToward - gaze, -.16, .16);

  }

  function animate(time) {
    if (destroyed) return;
    accumulator += Math.min(time - previousTime, 6 * TICK);
    previousTime = time;
    const shouldPaint = accumulator >= TICK;
    while (accumulator >= TICK) {
      accumulator -= TICK;
      tick();
    }
    if (shouldPaint) paint();
    frame = requestAnimationFrame(animate);
  }

  const controller = new AbortController();
  const listen = (target, name, callback) =>
    target.addEventListener(name, callback, { signal: controller.signal });
  function pointerPoint(event) {
    const matrix = scene.root.getScreenCTM();
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  }
  function hitAt(point, radius = 5) {
    let best = null, distance = radius ** 2;
    for (const piece of [...pieces.values()].reverse()) {
      if (piece === carried || piece.queued || piece.emerging || piece.discarding) continue;
      const contact = closestSurface(piece, point, distance);
      if (contact) {
        best = { piece, contact };
        distance = contact.distance;
        if (!distance) break;
      }
    }
    return best;
  }
  function clearHover() {
    hoverPoint = null;
    if (selected?.fixed) updateOutline(selected);
  }
  listen(scene.root, 'pointerdown', (event) => {
    if (event.button !== 0 || drag || !event.isPrimary) return;
    container.focus({ preventScroll: true });
    const point = pointerPoint(event);
    hoverPoint = point;
    const matrix = scene.root.getScreenCTM();
    const radius = event.pointerType === 'touch' ? clamp(12 / Math.hypot(matrix.a, matrix.b), 5, 24) : 5;
    const hit = hitAt(point, radius);
    const piece = hit?.piece ?? null;
    selectPiece(piece);
    if (piece?.fixed) updateOutline(piece, piece);
    if (!piece) return;
    event.preventDefault();
    if (piece.fixed) return;
    const { body } = piece;
    const { contact } = hit;
    const dx = contact.x - body.position.x, dy = contact.y - body.position.y;
    const c = Math.cos(body.angle), s = Math.sin(body.angle);
    drag = {
      piece, pointerId: event.pointerId, pressedAt: ticks, target: point,
      startX: event.clientX, startY: event.clientY, started: false, constraint: null,
      contactOffset: { x: contact.x - point.x, y: contact.y - point.y },
      local: { x: (c * dx + s * dy) / piece.scale, y: (c * dy - s * dx) / piece.scale },
    };
    scene.root.setPointerCapture(event.pointerId);
  });
  listen(scene.root, 'pointermove', (event) => {
    if (!event.isPrimary) return;
    const point = pointerPoint(event);
    hoverPoint = event.pointerType === 'touch' && !event.buttons ? null : point;
    if (!drag) {
      const hit = hitAt(point);
      if (selected?.fixed) updateOutline(selected, hoverPoint && (hit?.piece ?? null));
      scene.root.style.cursor = hit?.piece.fixed ? 'pointer' : hit ? 'grab' : '';
      return;
    }
    if (event.pointerId !== drag.pointerId) return;
    drag.target = point;
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) >= 3) drag.started = true;
  });
  listen(scene.root, 'pointerleave', (event) => { if (event.isPrimary) clearHover(); });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    listen(scene.root, event, (event) => {
      if (event.pointerId === drag?.pointerId) endDrag();
      if (event.isPrimary && (event.type === 'pointercancel' || (event.type === 'pointerup' && event.pointerType === 'touch'))) clearHover();
    });
  }

  const directionKeys = {
    arrowleft: 'left',
    a: 'left',
    arrowright: 'right',
    d: 'right',
  };
  function controlKey(event) {
    const key = event.key.toLowerCase();
    if (['e', 'f', 'h', 'q'].includes(key)) return key;
    return ({ KeyE: 'e', KeyF: 'f', KeyH: 'h', KeyQ: 'q' })[event.code] ?? key;
  }
  const controlsGuide = document.getElementById('controls-guide');
  if (controlsGuide) listen(controlsGuide, 'beforetoggle', event => {
    if (event.newState === 'open') releaseControls();
  });
  listen(window, 'keydown', (event) => {
    if (
      event.defaultPrevented ||
      controlsGuide?.matches(':popover-open') ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.target.closest?.(
        'input,textarea,select,[contenteditable]:not([contenteditable=false]),dialog,[aria-modal=true]',
      ) ||
      document.querySelector('dialog[open],[aria-modal=true]:not([hidden])')
    )
      return;
    const key = controlKey(event);
    if (key === ' ' && event.target.closest?.('button,a[href],summary')) return;
    if (key === 'escape' && selected) selectPiece(null);
    if (directionKeys[key]) {
      event.preventDefault();
      if (!event.repeat) setMove(directionKeys[key], true, key);
    } else if (['arrowup', ' ', 'w'].includes(key)) {
      event.preventDefault();
      if (!event.repeat) jump();
    } else if (key === 'e') {
      event.preventDefault();
      if (!event.repeat) equipNearby();
    } else if (key === 'f') {
      event.preventDefault();
      if (!event.repeat) equipment.act(carried);
    } else if (key === 'h' && selected) {
      event.preventDefault();
      if (!event.repeat) startPinHold('keyboard');
    } else if (key === 'q') {
      event.preventDefault();
      if (!event.repeat) {
        if (carried) placeCarried();
        else if (selected) void discardPiece(selected);
        else onActivity('discard-empty');
      }
    }
  });
  listen(window, 'keyup', (event) => {
    const key = controlKey(event);
    if (key === 'h') endPinHold('keyboard');
    const direction = directionKeys[event.key.toLowerCase()];
    if (direction) setMove(direction, false, event.key.toLowerCase());
  });
  listen(window, 'blur', clearControls);
  listen(container, 'focusout', (event) => {
    if (!container.contains(event.relatedTarget)) endPinHold();
  });
  listen(document, 'visibilitychange', () => {
    if (document.hidden) clearControls();
  });

  function destroy() {
    destroyed = true;
    cancelAnimationFrame(frame);
    clearControls();
    equipment.destroy();
    controls.destroy();
    controller.abort();
    for (const piece of pieces.values()) URL.revokeObjectURL(piece.url);
    Composite.clear(engine.world, false);
    Engine.clear(engine);
    scene.root.remove();
  }

  container.dataset.mode = 'playing';
  container.dataset.expression = expression;
  delete container.dataset.outcome;
  delete container.dataset.geometry;
  delete container.dataset.colliderParts;
  container.dataset.selected = container.dataset.carried = container.dataset.nearby = '';
  container.dataset.objectCount = '0';
  paint();
  frame = requestAnimationFrame(animate);
  return {
    place,
    setRiftAnticipation(active) {
      if (active === riftAnticipating) return;
      riftAnticipating = active;
      scene.rift.setAnticipating(active);
      scene.lighting.riftLight.style.opacity = active ? 1 : 0;
    },
    companionGoal() {
      if (won || respawnTicks) return null;
      if (warden.defeated) return 'flag';
      if (carried) return carried.equipKind === 'sword' ? 'swordAttack' : 'attack';
      const visible = [...pieces.values()].filter(piece => !piece.queued && !piece.discarding);
      const weapons = visible.filter(piece => piece.equipKind !== 'none');
      if (weapons.length) return weapons.some(piece => !piece.fixed) ? 'equip' : 'unpin';
      if (vesper.position.x >= RIGHT_EDGE - 50) return 'weapon';
      if (!visible.length) return container.closest('[data-hardcore="true"]') ? 'light' : 'cross';
      return visible.some(piece => piece.lightKind === 'none') ? 'place' : 'cross';
    },
    setHardcore(enabled) {
      scene.lighting.setHardcore(enabled);
      const dust = scene.root.querySelector('[data-role="particles"]');
      scene.root.insertBefore(dust, enabled ? scene.root.querySelector('[data-role="cave-darkness"]') : null);
    },
    selectedDrawing: () => selected?.asset.id,
    discardSelected: () => discardPiece(selected),
    useEquipment: () => equipment.act(carried),
    setExpression,
    toggleEquipment,
    setMove,
    jump,
    reset,
    destroy,
  };
}
