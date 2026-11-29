import Matter from 'matter-js';

const { Body, Bounds, Query, Vertices } = Matter;
const verbs = { sword: 'Swing', throwable: 'Throw', wand: 'Cast' };
const limit = (n, min, max) => Math.max(min, Math.min(max, n));

function gripPoint(piece) {
  const { body, grip, scale } = piece;
  return {
    x: body.position.x + grip.contactX * scale,
    y: body.position.y + grip.contactY * scale,
  };
}

function tipOffset(piece) {
  const { hilt, tip } = piece.grip.weapon;
  const x = (tip.x - hilt.x) * piece.scale, y = (tip.y - hilt.y) * piece.scale;
  const c = Math.cos(piece.body.angle), s = Math.sin(piece.body.angle);
  return { x: x * c - y * s, y: x * s + y * c };
}

// Intersect the swept line with actual convex contours. A short ray with
// two flanking samples also catches the grazing edge of a fireball.
function firstContact(from, to, bodies) {
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return null;
  const bounds = {
    min: { x: Math.min(from.x, to.x) - 2.5, y: Math.min(from.y, to.y) - 2.5 },
    max: { x: Math.max(from.x, to.x) + 2.5, y: Math.max(from.y, to.y) + 2.5 },
  };
  let best = null;
  for (const body of bodies) {
    if (!Bounds.overlaps(bounds, body.bounds)) continue;
    const parts = body.parts.length > 1 ? body.parts.slice(1) : body.parts;
    for (const part of parts) {
      if (!Bounds.overlaps(bounds, part.bounds)) continue;
      const vertices = part.vertices;
      for (const offset of [0, -2.25, 2.25]) {
        const start = {
          x: from.x - (dy * offset) / length,
          y: from.y + (dx * offset) / length,
        };
        if (Vertices.contains(vertices, start))
          return { body, point: start, t: 0 };
        for (let j = 0; j < vertices.length; j++) {
          const a = vertices[j],
            b = vertices[(j + 1) % vertices.length];
          const ex = b.x - a.x,
            ey = b.y - a.y,
            det = dx * ey - dy * ex;
          if (Math.abs(det) < 1e-8) continue;
          const ax = a.x - start.x,
            ay = a.y - start.y;
          const t = (ax * ey - ay * ex) / det,
            u = (ax * dy - ay * dx) / det;
          if (t < 0 || t > 1 || u < 0 || u > 1 || (best && best.t <= t))
            continue;
          best = { body, t, point: { x: a.x + u * ex, y: a.y + u * ey } };
        }
      }
    }
  }
  return best;
}

function push(body, side, strength) {
  if (!body || body.isStatic) return;
  Body.setVelocity(body, {
    x: limit(body.velocity.x + side * strength, -10, 10),
    y: Math.min(body.velocity.y, -strength * 0.55),
  });
}

export function mountEquipment({
  root,
  container,
  node,
  solids,
  hero,
  enemy,
  onEnemyHit = () => {},
  held,
  facing,
  isDrawing,
  throwHeld,
  reduced,
  burst,
  wandGlow,
  onSound = () => {},
}) {
  const layer = node('g', {
    'data-role': 'equipment-effects',
    'pointer-events': 'none',
  });
  root.append(layer);
  const attackButton = container.closest('#stage')?.querySelector('#touch-attack');
  const thrown = new Map();
  const shots = [],
    hits = [];
  let equipped,
    swing,
    casting,
    cooldown = 0;

  let pointer;
  const input = new AbortController();
  root.addEventListener('pointermove', event => {
    pointer = event.pointerType === 'mouse' && !event.buttons
      ? { x: event.clientX, y: event.clientY } : null;
  }, { signal: input.signal });
  for (const event of ['pointerdown', 'pointerleave', 'pointercancel'])
    root.addEventListener(event, () => { pointer = null; }, { signal: input.signal });
  window.addEventListener('blur', () => { pointer = null; }, { signal: input.signal });

  function aimPoint() {
    const matrix = root.getScreenCTM();
    return pointer && matrix ? new DOMPoint(pointer.x, pointer.y).matrixTransform(matrix.inverse()) : null;
  }

  function sync(piece) {
    piece = piece && verbs[piece.equipKind] && !piece.discarding ? piece : null;
    if (piece !== equipped) {
      stopSwing();
      stopCast();
      equipped = piece;
      if (attackButton) {
        attackButton.hidden = !piece;
        if (piece) attackButton.setAttribute('aria-label', verbs[piece.equipKind] + ' ' + piece.asset.name);
      }
    }
  }

  function mark(point, body) {
    const spark = node('g', {
      transform: `translate(${point.x} ${point.y})`,
      'data-role': 'equipment-impact',
      'data-hit':
        body === enemy ? 'enemy' : isDrawing(body) ? 'drawing' : 'terrain',
    });
    spark.innerHTML =
      '<path d="m-11 1 5-1-2-4 5 2 3-8 1.5 7.6 5-4.1-2 5.6 6.7 1L4 2.5l1.4 4.2-4.3-2.8-2.5 6.1L-3 3.6l-5 2.1 3.1-4Z" fill="#ef9c56"/><path d="m-5.8.2 4.1-1L0-5l1.2 4 3.7.6-3.5 2-1.2 2.9-1.4-3.3Z" fill="#ffebac"/>';
    layer.append(spark);
    hits.push({ node: spark, life: 11 });
    if (!reduced.matches)
      burst(
        point.x,
        point.y,
        8,
        ['#ffd185', '#f9a562', '#ffecd0'],
        0.84,
        0,
        'spark',
      );
  }

  function sweep(from, to, ignore) {
    const bodies = solids().filter(
      (body) =>
        (!body.isSensor || body === enemy) && body !== hero && body !== ignore,
    );
    return firstContact(from, to, bodies);
  }

  function impact(hit, kind, side, strength) {
    onSound('impact');
    mark(hit.point, hit.body);
    if (hit.body === enemy) onEnemyHit(kind, side);
    else push(hit.body, side, strength);
  }

  function stopSwing() {
    if (!swing) return;
    swing.piece.view.art.removeAttribute('transform');
    swing.trace.remove();
    swing = null;
  }

  function slash(piece) {
    onSound('swing');
    const trace = node('path', {
      'data-role': 'sword-swing',
      fill: '#ebddaa',
      opacity: reduced.matches ? 0 : 0.55,
    });
    layer.append(trace);
    swing = {
      piece,
      trace,
      age: 0,
      angle: 0,
      struck: new Set(),
    };
    advanceSwing();
  }

  function advanceSwing() {
    const { piece, trace, struck } = swing;
    const t = swing.age++ / 20;
    if (t >= 1) {
      stopSwing();
      return;
    }
    const side = facing();
    const tip = tipOffset(piece);
    const rest = Math.atan2(tip.y, tip.x) * 180 / Math.PI;
    const forwardArc = t < .22
      ? -18 * Math.sin(t / .22 * Math.PI / 2)
      : t < .64
        ? -18 + 121 * (.5 - .5 * Math.cos((t - .22) / .42 * Math.PI))
        : 103 * (.5 + .5 * Math.cos((t - .64) / .36 * Math.PI));
    const intendedRest = -90 + 10 * side;
    let angle = side * forwardArc + (intendedRest - rest) * Math.sin(t * Math.PI);
    const grip = gripPoint(piece);
    const point = (degrees, length = 1) => {
      const r = (degrees * Math.PI) / 180;
      return {
        x: grip.x + length * (tip.x * Math.cos(r) - tip.y * Math.sin(r)),
        y: grip.y + length * (tip.x * Math.sin(r) + tip.y * Math.cos(r)),
      };
    };
    const hit = sweep(grip, point(angle), piece.body);
    if (hit?.body.isStatic && !hit.body.isSensor) {
      // Stop the visible blade at the wall or floor, even during its return stroke.
      let free = swing.angle, blocked = angle;
      for (let i = 0; i < 7; i++) {
        const sample = (free + blocked) / 2;
        if (firstContact(grip, point(sample), [hit.body])) blocked = sample;
        else free = sample;
      }
      angle = free;
    }
    const { hilt } = piece.grip.weapon;
    piece.view.art.setAttribute('transform', `rotate(${angle} ${hilt.x} ${hilt.y})`);
    const end = point(angle);
    if (t > 0.25 && t < 0.68) {
      const previous = point(swing.angle),
        inner = point(angle, 0.8);
      trace.setAttribute(
        'd',
        `M${previous.x} ${previous.y}Q${end.x} ${end.y} ${inner.x} ${inner.y}L${grip.x} ${grip.y}Z`,
      );
      if (hit && !struck.has(hit.body)) {
        struck.add(hit.body);
        impact(hit, 'sword', side, 3.5);
      }
    } else trace.removeAttribute('d');
    swing.angle = angle;
  }

  function stopCast() {
    if (!casting) return;
    casting.piece.view.art.removeAttribute('transform');
    casting.piece.light.aim('');
    casting.focus.remove();
    casting = null;
  }

  function cast(piece) {
    const focus = node('circle', { 'data-role': 'wand-focus', r: 1.8, fill: '#ffdf91' });
    layer.append(focus);
    casting = { piece, focus, age: 0, target: aimPoint() };
    advanceCast();
  }

  function advanceCast() {
    const { piece, focus } = casting;
    const frame = casting.age++;
    if (frame >= 16) {
      stopCast();
      return;
    }
    const side = facing();
    const grip = gripPoint(piece), tip = tipOffset(piece);
    const aim = frame <= 6 ? frame / 6 : Math.min(1, (16 - frame) / 7);
    const blend = reduced.matches ? 0 : aim * aim * (3 - 2 * aim);
    let angle = side * (10 * Math.PI / 180) * blend;
    function muzzle(radians) {
      const c = Math.cos(radians), s = Math.sin(radians);
      return { x: grip.x + tip.x * c - tip.y * s, y: grip.y + tip.x * s + tip.y * c };
    }
    const hit = sweep(grip, muzzle(angle), piece.body);
    if (hit) {
      // Stop the wand against close cover so a long wand cannot fire through it.
      let free = 0, blocked = angle;
      for (let i = 0; i < 8; i++) {
        const sample = (free + blocked) / 2;
        if (firstContact(grip, muzzle(sample), [hit.body])) blocked = sample;
        else free = sample;
      }
      angle = free;
    }
    const { hilt } = piece.grip.weapon;
    const rotation = `rotate(${angle * 180 / Math.PI} ${hilt.x} ${hilt.y})`;
    piece.view.art.setAttribute('transform', rotation);
    piece.light.aim(rotation);
    const from = muzzle(angle);
    focus.setAttribute('cx', from.x);
    focus.setAttribute('cy', from.y);
    focus.setAttribute('opacity', frame <= 6 ? .25 + .75 * aim : Math.max(0, 1 - (frame - 6) / 4));
    if (frame === 6) fire(piece, side, from, casting.target);
  }

  function fire(piece, side, from, target) {
    onSound('fire');
    const shot = node('g', { 'data-role': 'fireball' });
    shot.innerHTML =
      '<path d="M-14-2q5 1 6-3l-1-3q5 1 7 4 3-2 2-6 7 5 8 10-.2 6-6.8 7C-3 8-7 4-10 5l2-4Z" fill="#cb6045" stroke="#86493c" stroke-width=".8"/><path d="M-6-2q3 2 4-2 1 2 3 2l1-4q5 4 4 7-1.5 4-5.1 4.5-4.4-.6-4.9-4.5Z" fill="#ffbf62"/><path d="M-1 1q2 1 3-3 3 2 2 4-.8 2.5-4 2Z" fill="#fff4c1"/>';
    shot.prepend(node('circle', { 'data-role': 'fireball-glow', r: 22, fill: wandGlow }));
    layer.append(shot);
    // A raised tip can sit above a nearby beetle or crate. Aim once at launch
    // so the bolt can reach that target while keeping a straight flight path.
    let angle;
    if (target && Math.hypot(target.x - from.x, target.y - from.y) > .5) {
      angle = Math.atan2(target.y - from.y, target.x - from.x);
    } else {
      const lift = Math.tan(4 * Math.PI / 180);
      let slope = -lift, nearest = 185;
      for (const body of solids()) {
        if (body === piece.body || (body !== enemy && !isDrawing(body))) continue;
        const dx = side * (body.position.x - from.x);
        const aimY = body.position.y - (body.bounds.max.y - body.bounds.min.y) * .2;
        const dy = aimY - from.y;
        if (dx < 12 || dx >= nearest || Math.abs(dy) > dx * 1.35) continue;
        const freeShotY = from.y - dx * lift;
        if (freeShotY >= body.bounds.min.y && freeShotY <= body.bounds.max.y) {
          slope = -lift;
        } else {
          slope = dy / dx;
        }
        nearest = dx;
      }
      angle = Math.atan2(slope, side);
    }
    const vx = 7.6 * Math.cos(angle), vy = 7.6 * Math.sin(angle);
    const rotation = angle * 180 / Math.PI;
    shots.push({
      node: shot,
      x: from.x,
      y: from.y,
      vx, vy, angle: rotation,
      side: Math.sign(vx) || side,
      ignore: piece.body,
      life: 150,
    });
    shot.setAttribute(
      'transform',
      `translate(${from.x} ${from.y}) rotate(${rotation})`,
    );
  }

  function act(piece = held()) {
    if (!piece || !verbs[piece.equipKind] || piece.discarding || cooldown)
      return false;
    if (piece !== equipped) sync(piece);
    const side = facing();
    if (piece.equipKind === 'throwable') {
      onSound('throw');
      const target = aimPoint();
      throwHeld();
      thrown.set(piece.body, {
        piece,
        mask: thrown.get(piece.body)?.mask ?? piece.body.collisionFilter.mask,
        steps: 0,
        airborne: true,
      });
      piece.body.collisionFilter.mask &= ~hero.collisionFilter.category;
      let velocity;
      if (target) {
        const dx = target.x - piece.body.position.x, dy = target.y - piece.body.position.y;
        const frames = limit(Math.hypot(dx, dy) / 9, 9, 60);
        // Matter integrates drag and gravity on three substeps per game frame.
        const drag = 1 - piece.body.frictionAir / 3;
        const count = Math.round(frames * 3);
        const sum = drag === 1 ? count : drag * (1 - drag ** count) / (1 - drag);
        const gravity = (.001 * (1000 / 180) ** 2) *
          (drag === 1 ? count * (count + 1) / 2 : (count - sum) / (1 - drag));
        velocity = { x: 3 * dx / sum, y: 3 * (dy - gravity) / sum };
      }
      Body.setVelocity(piece.body, velocity ?? {
        x: side * 6.8 + hero.velocity.x * 0.3,
        y: side === piece.grip.side ? -5.7 : -7.4,
      });
      Body.setAngularVelocity(piece.body, side * 0.055);
      sync(null);
    } else if (piece.equipKind === 'wand') cast(piece);
    else slash(piece);
    cooldown = piece.equipKind === 'sword' ? 21 : 17;
    return true;
  }

  attackButton?.addEventListener('click', () => {
    act();
    container.focus({ preventScroll: true });
  }, { signal: input.signal });

  function advanceThrows() {
    if (!thrown.size) return;
    const world = solids();
    for (const [body, release] of thrown) {
      const { piece } = release;
      release.steps++;
      const inactive =
        body.isStatic ||
        piece.queued ||
        piece.emerging ||
        piece.discarding ||
        piece.view.prop.dataset.selected === 'true' ||
        !world.includes(body);
      if (inactive) release.airborne = false;
      if (body.speed < 0.8) release.airborne = false;
      if (release.airborne) {
        const obstacles = world.filter(
          (other) => other !== body && other !== hero && !other.isSensor,
        );
        const activeEnemy = enemy && solids().includes(enemy);
        let enemyContact;
        let landed = false;
        for (const part of piece.parts) {
          if (activeEnemy && !enemyContact)
            enemyContact = Query.collides(part, [enemy])[0];
          if (!landed) landed = Query.collides(part, obstacles).length > 0;
        }
        if (enemyContact) {
          // A launched rock can score once. It stays in the room to be picked up and thrown again.
          release.airborne = false;
          impact(
            { body: enemy, point: enemyContact.supports[0] },
            'throwable',
            Math.sign(body.velocity.x),
            0,
          );
        } else if (landed) release.airborne = false;
      }
      if (
        inactive ||
        (release.steps >= 12 && !Bounds.overlaps(body.bounds, hero.bounds))
      ) {
        body.collisionFilter.mask = release.mask;
        if (!release.airborne) thrown.delete(body);
      }
    }
  }

  function tick(piece) {
    sync(piece);
    if (cooldown) cooldown--;
    advanceThrows();
    if (swing) advanceSwing();
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      const next = { x: s.x + s.vx, y: s.y + s.vy };
      const hit = sweep(s, next, s.ignore);
      if (hit || --s.life <= 0 || next.x < 0 || next.x > 960 || next.y > 480) {
        if (hit) {
          impact(hit, 'wand', s.side, 4.2);
        }
        s.node.remove();
        shots.splice(i, 1);
        continue;
      }
      if (s.life % 3 === 0)
        burst(s.x, s.y, 1, ['#ffb965'], .3, -s.vx * .06, 'ember');
      s.x = next.x;
      s.y = next.y;
      s.node.setAttribute(
        'transform',
        `translate(${s.x} ${s.y}) rotate(${s.angle})`,
      );
    }
    // The newly emitted bolt gets one rendered frame at the tip before its first step.
    if (casting) advanceCast();
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (--h.life <= 0) {
        h.node.remove();
        hits.splice(i, 1);
      } else h.node.setAttribute('opacity', Math.min(1, h.life / 5));
    }
  }

  function reset() {
    sync(null);
    cooldown = 0;
    for (const [body, release] of thrown)
      body.collisionFilter.mask = release.mask;
    thrown.clear();
    for (const item of [...shots, ...hits]) item.node.remove();
    shots.length = hits.length = 0;
  }

  return {
    act,
    tick,
    sync,
    reset,
    destroy() {
      reset();
      input.abort();
      if (attackButton) attackButton.hidden = true;
      layer.remove();
    },
  };
}
