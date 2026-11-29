// Body coordinates are relative to the feet. The front drawing opens the two
// cloak panels across the shoulders; the far panel turns edge-on in profile.
const mix = (from, to, amount) => from + (to - from) * amount;

function limb(kind, side) {
  const front = side === 'front';
  const fill = front ? '#69857a' : '#58736c';
  return `<g data-${kind}="${side}">
    <path data-segment="upper" d="M-2.3-1Q0-2.6 2.3-.6l-.6 11.2-2.9.2Z" fill="${fill}"/>
    <path data-segment="lower" d="m-1.7-.9 3.1.1.4 4.3-1 7.2-2.2-.1-.8-6.1Z" fill="${front ? '#87978a' : '#718579'}"/>
    <path data-extremity fill="${kind === 'arm' ? '#c5c2a6' : '#6e8074'}"/>
  </g>`;
}

// Both ends overlap the neighbouring joint, including at a fully bent elbow.
function bone(node, ax, ay, bx, by) {
  const x = bx - ax,
    y = by - ay;
  const length = Math.hypot(x, y) || 1;
  node.setAttribute(
    'transform',
    `matrix(${y / length} ${-x / length} ${x / 10} ${y / 10} ${ax} ${ay})`,
  );
}

function joints(group) {
  return {
    upper: group.querySelector('[data-segment=upper]'),
    lower: group.querySelector('[data-segment=lower]'),
    tip: group.querySelector('[data-extremity]'),
  };
}

function wing(side) {
  return `<g data-wing="${side}">
    <path d="M1-2Q-8-1-13 9l-4.5 12 4.2-1.7-3 7.2 5.8-3.2-2.5 7.7Q-2.5 23 1.8 13L4 2Z" fill="${side === 'front' ? '#4e8079' : '#447370'}"/>
    <path d="M.9.3q-2.4 16.5-11.1 26.4l2.4-8.1-3.4 1.6Q-5 10 .9.3Z" fill="#345d5d" stroke="none"/>
    <path d="M-.8 3.3q-4.7 12.3-11.8 20m7.3-11.5-4 2.3" fill="none" stroke="#9aae9a" stroke-width="1"/>
  </g>`;
}

export function drawCourierBody(group) {
  group.setAttribute('stroke', '#203d40');
  group.setAttribute('stroke-width', '1.5');
  group.setAttribute('stroke-linecap', 'round');
  group.setAttribute('stroke-linejoin', 'round');
  group.innerHTML = `
    ${limb('leg', 'back')}${limb('leg', 'front')}
    ${wing('back')}${limb('arm', 'back')}
    <g data-chest>
      <path d="M-10-39q10-7 20 0l3 10-4 14-4 3-5 4-4-4-6-2-2-13Z" fill="#3d6260"/>
      <path d="M-5-36q5 2 10-.3l-.6 18.7L0-12l-4.6-5.5Z" fill="#789184" stroke="none"/>
      <path d="m-.2-30 .4 15.7" fill="none" stroke="#b0b199" stroke-width=".95"/>
    </g>
    <g data-scarf="tail"><path d="M.4-.7c-6.4.3-12 4.5-18.8 3.1l-5.4-1.5 4.3 4.2-3 1.9q7 1.8 15.8-2L1.4 2Z" fill="#a2664d"/></g>
    ${wing('front')}
    <path data-bag-strap fill="none" stroke="#b29570" stroke-width="2.6"/>
    <g data-satchel><path d="m-5-.7 9.4-.9 1.2 7-3.1 2.5-6.8-.4Z" fill="#87674e"/><path d="m-4.7-.3 4.4 3.6 5-3.8" fill="none" stroke="#c9a47b" stroke-width="1.15"/></g>
    ${limb('arm', 'front')}
    <g data-collar><path d="M-10.9-39.7q1.5-3.7 6.2-4.5l14 .8 2 4.3-7.7 4-8.3-.2Z" fill="#9b634b"/>
      <path d="M1.3-39.6q-3.1 1.4-2 3.8 1.1 1.7 4 .1-1.1 3.9-4.8 3-3.2-1.2-2.3-4.3.7-1.9 5.1-2.6Z" fill="#ebc98c" stroke="#6e624b" stroke-width=".6"/>
    </g>`;
  const arm = {},
    leg = {};
  for (const side of ['back', 'front']) {
    arm[side] = joints(group.querySelector(`[data-arm=${side}]`));
    leg[side] = joints(group.querySelector(`[data-leg=${side}]`));
  }
  const nearWing = group.querySelector('[data-wing=front]');
  const farWing = group.querySelector('[data-wing=back]');
  const farArm = group.querySelector('[data-arm=back]');
  const chest = group.querySelector('[data-chest]');
  const scarf = group.querySelector('[data-scarf]');
  const collar = group.querySelector('[data-collar]');
  const sash = group.querySelector('[data-bag-strap]');
  const bag = group.querySelector('[data-satchel]');
  let lastTick = 0,
    air = 0,
    grip = 0,
    strideWeight = 0;
  let chestFacesPlayer;
  let gripPoint = { x: 0, y: -29 };

  return function paint(p) {
    const elapsed = Math.min(8, p.ticks - lastTick);
    const follow = p.reduced ? 1 : 1 - Math.pow(0.65, elapsed);
    lastTick = p.ticks;
    air = mix(air, Number(p.inAir && !p.reduced), follow);
    grip = mix(grip, Number(Boolean(p.palm)), follow);
    if (p.palm) gripPoint = p.palm;
    strideWeight = mix(strideWeight, Number(p.running && !p.reduced), follow);
    const yaw = Math.abs(p.gaze);
    const frontal = yaw < 0.48;
    if (frontal !== chestFacesPlayer) {
      group.insertBefore(farArm, frontal ? sash : chest);
      chestFacesPlayer = frontal;
    }
    const step = Math.sin(p.stride) * strideWeight;
    const rise = 1 - p.descent;
    const breath = p.breathing * 0.5;
    const wing = p.celebration && !p.reduced ? 27 : p.wingFlow;
    const near = -mix(9.3, 4, yaw);
    const far = mix(9.3, -4.6, yaw);
    const shoulder = -38.9 + breath;
    chest.setAttribute(
      'transform',
      `translate(${yaw * 1.3} ${breath}) scale(${1 - yaw * 0.23} 1)`,
    );
    nearWing.setAttribute(
      'transform',
      `translate(${near} ${shoulder}) rotate(${mix(-13, 8, yaw) + wing * (0.25 + yaw * 0.67)}) scale(${mix(0.78, 1.23, yaw)} 1)`,
    );
    farWing.setAttribute(
      'transform',
      `translate(${far} ${shoulder - 0.8}) rotate(${mix(13, 15, yaw) + wing * (0.16 + yaw * 0.85)}) scale(${mix(-0.79, 1.14, yaw)} .94)`,
    );
    scarf.setAttribute(
      'transform',
      `translate(${-5 - yaw} ${-40 + breath}) rotate(${mix(-51, 0, yaw) + p.scarfFlow}) scale(${mix(0.79, 1.12, yaw)} 1)`,
    );
    collar.setAttribute(
      'transform',
      `translate(${yaw * 0.9} ${breath}) scale(${1 - 0.09 * yaw} 1)`,
    );
    const bagX = mix(1, 4, yaw),
      bagY = -23 + breath;
    sash.setAttribute(
      'd',
      `M${mix(-6, -5, yaw)} ${-37 + breath} Q-2 -29 ${bagX} ${bagY + 1}`,
    );
    bag.setAttribute(
      'transform',
      `translate(${bagX} ${bagY}) rotate(${mix(3, -13, yaw) + step * 4})`,
    );

    for (const [side, sign] of [
      ['back', -1],
      ['front', 1],
    ]) {
      const phase = step * sign;
      const hip = sign * 4.7 + yaw * 0.5;
      const lead = side === 'front';
      const knee =
        sign * (6 + yaw) -
        phase * 3 +
        air * (lead ? 5.5 * rise + 3 * p.descent : 3 * rise - 2 * p.descent);
      const heel =
        sign * 6.5 -
        phase * 10 +
        air * (lead ? 1.9 * rise + 7 * p.descent : -8 * rise - 2 * p.descent);
      const kneeY =
        -9.5 -
        Math.max(0, phase) * 2.5 -
        air * (lead ? 8 * rise + 1.5 * p.descent : 1.5 * rise + 5 * p.descent);
      const heelY =
        -0.9 -
        Math.max(0, phase) * 4 -
        air * (lead ? 9 * rise + p.descent : 3.5 * rise + 7.5 * p.descent);
      const toe = mix(sign * 4.5, 6, yaw);
      bone(leg[side].upper, hip, -18.8, knee, kneeY);
      bone(leg[side].lower, knee, kneeY, heel, heelY);
      leg[side].tip.setAttribute(
        'd',
        `M${heel - 1.5} ${heelY - 1.8}q1.5-1 3 .1L${heel + toe + 1} ${heelY + 0.25}l-.3 1.1L${heel - 1.4} ${heelY + 1.1}Z`,
      );

      const sleeve = sign * mix(9.6, 5.2, yaw);
      let elbow = mix(sign * 12.2, sign * 6.4, yaw) + phase * 2.4;
      let hand = mix(sign * 12.8, sign * 7, yaw) + phase * 6.3;
      let elbowY = -27.6 + breath;
      let handY = -20.5 + breath + Math.sin(p.stride) * strideWeight * 0.9;
      const gesture =
        side === 'front'
          ? p.listening + (p.celebration || p.worried ? 0.8 : 0)
          : 0;
      elbow += gesture * 1.5 + air * sign * 2.6;
      hand += air * sign * (3 + p.descent * 2) + gesture * 0.8;
      handY -= gesture * 9 + air * 4.7;
      if (side === 'front') handY -= p.syllable * 1.4;
      const gripX = (gripPoint.x - (lead ? 0 : 2.4 * Math.sign(gripPoint.x))) * p.visualFacing;
      const gripY = gripPoint.y + (lead ? 0 : 1.6);
      elbow = mix(elbow, mix(sleeve, gripX, .53), grip);
      elbowY = mix(elbowY, mix(shoulder, gripY, .58) + 6.5, grip);
      hand = mix(hand, gripX, grip);
      handY = mix(handY, gripY, grip);
      bone(arm[side].upper, sleeve, shoulder + 2, elbow, elbowY);
      bone(arm[side].lower, elbow, elbowY, hand, handY);
      arm[side].tip.setAttribute(
        'd',
        `M${hand - 1.6} ${handY - 1.5}q1.4-1.2 3-.3l1.1 1.5-.9 2-1.7.6-1.7-1.6Z`,
      );
    }
  };
}
