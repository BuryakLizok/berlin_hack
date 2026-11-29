// The sentinel faces right in local space. Its feet remain planted through
// the warning crouch while the shell rolls forward and the jaws spread.
export function mountWarden(root, node) {
  const warden = node('g', {
    'data-role': 'gate-warden',
    'pointer-events': 'none',
    visibility: 'hidden',
  });
  warden.innerHTML = `
    <ellipse cx="-2" cy="-.4" rx="22" ry="2.3" fill="#07191a" opacity=".66"/>
    <g data-pose>
      <g data-far-legs></g>
      <g data-shell stroke-linejoin="round">
        <path d="m-22.9-10.8-2.2-6.1 4.1-2.1 2.3-8.5 2.2 2.6 2-8.1 3.3 3.1 4.4-7.6 1.4 7.8 4.4-3.6.3 5.3 4.4-2.2-.9 5.2L9-19 7-10.3l-8.9 4.1-11.3-.3Z" fill="#172f34" stroke="#0b2227" stroke-width="1.25"/>
        <path d="m-21.7-16.4 3.6-7.5 3.2-2 3.1-4 3.6.9q6.3-.1 11 4.9l-3.4 4.8-8.1 4.4-9.8 2.6Z" fill="#506a69"/>
        <path d="m-20.3-15.4 7.3-3.1 6.4-5.2 5.2-1.4-4.3 6.3-7.4 4.6-6 1.6Z" fill="#344d51"/>
        <path d="m-13.5-27.5 1.9-2.1 3.3.8 2.8-5.9-.4 6.5 4.5 2.4-6-1.2-5.8 3.7 3.1-3.4Z" fill="#b0ae87"/>
        <path d="m-23.2-16.4 3.6 5.5 8.6 2.7 8.5-1.3 4.8-4.8-6.9 2.7-9-.6-7.7-3.2Z" fill="#273f42"/>
        <path d="m-17-10.4 3.2 1.8m1.8-.9 3.8 1.6m1.6-1.8 3.3.8" fill="none" stroke="#71827a" stroke-width=".85"/>
        <path d="m-1.1-23.3 4-5.6.7-5.8 2.8 5.3 5.5 1.3 4.3 5.6-4.7 5.2-6.3 1.7-6.7-2.9Z" fill="#425857" stroke="#182c30" stroke-width="1"/>
        <path d="m.4-22 4.1-5.3 5.7.6-4.1.5-3.3 4.2Z" fill="#c5b38b"/>
        <path d="m8.8-22.7 6.3-3.5 5.1 2.9 2.4 3.7-2.6 5.4-5.8 3.1-5.5-3.4-2.4-4.4Z" fill="#233a3d" stroke="#10272a" stroke-width="1"/>
        <path d="m11.2-22.9 3.8-2.1 4.1 2.4-3.4-.9-3.1 2Z" fill="#a0a28a"/>
        <g data-jaw>
          <path d="m17.8-16.6 5.4-2.4 3.7-5.2 2.3-7.4.2 8.4-1.9 5.7-2.8 3.2-2.5.9-4.1.1Z" fill="#a09674" stroke="#263c3c" stroke-width=".9"/>
          <path d="m20.6-13.6 5-2.7 2.8-5.9-1.6 8.1-4 4.5-5.8.1-2.9-3.7Z" fill="#c7b588" stroke="#20363a" stroke-width=".95"/>
          <path d="m25.1-15.5.3-3.4 2.1 1.4Z" fill="#bfb08b"/>
        </g>
        <path data-eye-glow d="M10.1-18.7q3-4.1 9.5-2.6l1.7 2.7-3.1 3.4-5.2.9Z" fill="#fb8b51" opacity=".32"/>
        <path d="m11.9-18.7 7-1.8-2.4 3.4-3.2.8Z" fill="#ffc273"/>
        <path d="m14.3-18.5 3.1-.9-1.2 1.4-1.6.5Z" fill="#fff0ac"/>
        <path d="m19.2-21.9 2-.7.9 1.8-1.5.7Z" fill="#f6af68"/>
      </g>
      <g data-legs></g>
    </g>
    <g data-chips visibility="hidden" stroke="#162c30" stroke-linejoin="round" stroke-width=".6">
      <path d="m0-2 4.3 1.1-2.7 3.2-2.9-1.9Z" fill="#c5bc8d"/>
      <path d="m-3-.8 5.6-1.4L1.1 2.3-.8 1.7Z" fill="#829b8c"/>
      <path d="m-1.6-2 4.2.1L.7 2.5-1.9 1Z" fill="#efe0a8"/>
      <path d="m-2.7-1.1 4.6-.7-.7 3.2Z" fill="#768f89"/>
    </g>`;
  root.insertBefore(warden, root.querySelector('[data-role="milo"]') ?? null);
  const pose = warden.querySelector('[data-pose]');
  const shell = warden.querySelector('[data-shell]');
  const jaw = warden.querySelector('[data-jaw]');
  const eyeGlow = warden.querySelector('[data-eye-glow]');
  const chips = warden.querySelector('[data-chips]');
  const farLegs = warden.querySelector('[data-far-legs]');
  const nearLegs = warden.querySelector('[data-legs]');
  // Each foot follows a planted stroke and a lifted return; the knee folds inside that arc.
  const legs = [
    [farLegs, -14, -20, -25, .5, '#394f50'], [farLegs, -5, -7, -10, 0, '#47605b'],
    [farLegs, 3, 10, 16, .5, '#425a56'], [nearLegs, -12, -20, -23, 0, '#72847a'],
    [nearLegs, -2, -5, -6, .5, '#90927a'], [nearLegs, 5, 12, 16, 0, '#889582'],
  ].map(([layer, hip, knee, toe, offset, fill]) => {
    const leg = node('g', { 'data-leg': '', 'stroke-linejoin': 'round' });
    const tibia = node('path', { fill, stroke: '#152c30', 'stroke-width': 1 });
    const foot = node('path', { 'data-toe': '', fill, stroke: '#192f30', 'stroke-width': .8 });
    const rim = node('path', { fill: 'none', stroke: layer === nearLegs ? '#d1c397' : '#758a80', 'stroke-width': .82 });
    leg.append(tibia, foot, rim);
    layer.append(leg);
    return { hip, knee, toe, offset, tibia, foot, rim };
  });
  let lastGait = -1;
  function drawFeet(stride, moving) {
    // Static guards and reduced-motion frames share a single planted drawing.
    const gait = moving ? stride : -2;
    if (lastGait === gait) return;
    lastGait = gait;
    for (const { hip, knee, toe, offset, tibia, foot, rim } of legs) {
      const phase = (stride + offset) * 2 * Math.PI;
      const sweep = moving ? Math.sin(phase) : 0;
      const lift = moving ? Math.max(0, Math.cos(phase)) : 0;
      const dir = toe < hip ? -1 : 1;
      const kx = knee + sweep * 1.9 + dir * lift * 1.4, ky = -8 - lift * 2.2;
      const tx = toe + sweep * 4.6, ty = -.7 - lift * 5.1;
      tibia.setAttribute('d', `M${hip-2} -14 L${kx-1.6} ${ky-1.1} L${tx-1.1} ${ty} l2.2 .1 L${kx+1.5} ${ky+1.5} L${hip+2} -10.8Z`);
      foot.setAttribute('d', `M${tx-1.3} ${ty-1.8} l${dir*2.5} .5 ${dir*3.8} 1.4 ${-dir*.9} .65 ${-dir*5.8} -.25Z`);
      rim.setAttribute('d', `M${hip} -12.4 L${kx} ${ky-.2} L${tx+(kx-tx)*.48} ${ty+(ky-ty)*.48}`);
    }
  }

  function paint(x, feet, facing, state, phase, reduced, stride, walking, impactDirection) {
    const t = Math.max(0, Math.min(1, phase));
    const pulse = reduced ? 0 : Math.sin(t * 2 * Math.PI);
    const ready = state === 'windup' ? (reduced ? 1 : t) : 0;
    const thrust = state === 'lunge' ? (reduced ? 1 : Math.sin(t * Math.PI)) : 0;
    const recovery = state === 'recover' ? (1 - t) : 0;
    const fall = state === 'defeated' ? t : 0;
    const flinch = state === 'hurt' && !reduced ? Math.sin(t * Math.PI) * (1 - t) : 0;
    warden.dataset.state = state;
    warden.setAttribute('visibility', fall >= 1 ? 'hidden' : 'visible');
    const recoilTime = Math.min(1, fall / .65);
    const travel = (1 - (1 - recoilTime) ** 2) * (reduced ? 6 : 43);
    const impactSide = impactDirection * facing;
    const tilt = impactSide * (reduced ? 9 : 59) * Math.sin(recoilTime * Math.PI / 2) + impactSide * 19 * flinch;
    const height = reduced ? 0 : Math.sin(recoilTime * Math.PI) * 14 + 5 * flinch;
    warden.setAttribute('transform', `translate(${x + impactDirection * travel} ${feet}) scale(${facing < 0 ? -1 : 1} 1)`);
    warden.setAttribute('opacity', fall < .73 ? 1 : (1 - fall) / .27);
    pose.setAttribute('transform', `translate(0 ${-height}) rotate(${tilt} ${impactSide > 0 ? 18 : -23} -1)`);
    const flash = state === 'defeated' || state === 'hurt' ? Math.max(0, 1 - t / .30) : 0;
    pose.style.filter = flash ? `brightness(${1 + flash * (reduced ? .65 : 2.1)})` : '';
    const scatter = state === 'defeated' && !reduced && fall < .62;
    chips.setAttribute('visibility', scatter ? 'visible' : 'hidden');
    if (scatter) {
      const elapsed = fall / .62;
      chips.setAttribute('opacity', Math.min(1, (1 - elapsed) * 3));
      Array.from(chips.children).forEach((chip, i) => {
        const dx = impactSide * (elapsed * (12 + i * 9) - travel) - 4;
        const dy = -21 - (17 + (i % 3) * 6) * Math.sin(elapsed * Math.PI) + elapsed * 10;
        chip.setAttribute('transform', `translate(${dx} ${dy}) rotate(${i * 72 + elapsed * (112 - i * 24)})`);
      });
    }
    const stepping = walking && !reduced;
    const step = stepping ? Math.sin(stride * 2 * Math.PI) : 0;
    drawFeet(stride, stepping);
    const breathe = walking ? -Math.abs(step) * .9 : state === 'guard' ? pulse * .62 : 0;
    shell.setAttribute('transform', `translate(${-ready * 2.2 + thrust * 3.3} ${breathe + ready * 2.3}) rotate(${-ready * 7 + thrust * 6 + recovery * 3} 0 -12)`);
    jaw.setAttribute('transform', `rotate(${-ready * 26 + thrust * 8} 17 -15)`);
    eyeGlow.setAttribute('opacity', .22 + ready * .65 + thrust * .54 + recovery * .2);
  }

  return { paint, destroy: () => warden.remove() };
}
