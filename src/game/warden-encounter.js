import Matter from 'matter-js';
import { mountWarden } from './gate-warden.js';

const { Bodies, Body, Composite, Query } = Matter;
const HOME = 755;
const MAX_HP = 3, HURT = 30;
const PATROL_LEFT = 742, PATROL_RIGHT = 842;
const WINDUP = 30, LUNGE = 20, RECOVER = 62, FALL = 48;

export function wardenEncounter(root, node, engine, floor, container) {
  const body = Bodies.rectangle(HOME, floor - 18, 48, 36, {
    isSensor: true, isStatic: true, label: 'Gate warden',
  });
  Composite.add(engine.world, body);
  const sprite = mountWarden(root, node);
  let state = 'patrol', age = 0, side = 1, destination = HOME;
  let patrolSide = 1, stride = 0, impactDirection = 1;
  let hp = MAX_HP;
  container.dataset.wardenHp = String(hp);
  container.dataset.warden = 'alive';

  function change(next) {
    state = next;
    age = 0;
  }

  function rest() {
    if (state === 'defeated') return;
    Body.setPosition(body, { x: HOME, y: floor - 18 });
    side = patrolSide = 1;
    stride = 0;
    change('patrol');
  }

  function walkTo(target, speed) {
    const distance = target - body.position.x;
    const step = Math.sign(distance) * Math.min(speed, Math.abs(distance));
    if (step) {
      side = Math.sign(step);
      stride = (stride + Math.min(.095, Math.abs(step) / 17)) % 1;
      Body.setPosition(body, { x: body.position.x + step, y: floor - 18 });
    }
    return Math.abs(distance) <= speed;
  }

  function advance(hero) {
    age++;
    const dx = hero.position.x - HOME;
    switch (state) {
      case 'patrol':
      case 'guard': {
        if (Math.abs(dx) > 205) {
          if (state !== 'patrol') change('patrol');
          const target = patrolSide > 0 ? PATROL_RIGHT : PATROL_LEFT;
          const speed = Math.min(.42, .13 + Math.abs(target - body.position.x) * .052);
          if (walkTo(target, speed)) patrolSide *= -1;
          break;
        }
        if (state !== 'guard') change('guard');
        if (!walkTo(HOME, 3.6)) break;
        side = dx < 0 ? -1 : 1;
        if (Math.abs(dx) < 118 && hero.bounds.max.y > floor - 70) {
          destination = HOME + side * 82;
          change('windup');
        }
        break;
      }
      case 'hurt': {
        const x = Math.max(PATROL_LEFT - 65, Math.min(PATROL_RIGHT + 35,
          body.position.x + impactDirection * 1.3 * Math.max(0, 1 - age / 15)));
        Body.setPosition(body, { x, y: floor - 18 });
        if (age >= HURT) change('patrol');
        break;
      }
      case 'windup':
        if (age >= WINDUP) change('lunge');
        break;
      case 'lunge': {
        const progress = Math.min(age / LUNGE, 1);
        Body.setPosition(body, { x: HOME + (destination - HOME) * progress, y: floor - 18 });
        if (Query.collides(hero, [body]).length) return true;
        if (age >= LUNGE) change('recover');
        break;
      }
      case 'recover':
        stride = (stride + 1 - Math.abs(destination - HOME) / (RECOVER * 17)) % 1;
        Body.setPosition(body, { x: destination + (HOME - destination) * Math.min(age / RECOVER, 1), y: floor - 18 });
        if (age >= RECOVER) change('guard');
        break;
    }
    return false;
  }

  function takeHit(direction) {
    if (hp === 0) return false;
    impactDirection = Math.sign(direction) || -side;
    hp -= 1;
    container.dataset.wardenHp = String(hp);
    if (hp > 0) {
      change('hurt');
      return false;
    }
    Composite.remove(engine.world, body);
    container.dataset.warden = 'defeated';
    change('defeated');
    return true;
  }

  function paint(reduced) {
    const duration = { windup: WINDUP, lunge: LUNGE, recover: RECOVER, hurt: HURT, defeated: FALL }[state];
    const phase = duration ? Math.min(1, age / duration) : (age % 120) / 120;
    const walking = state === 'patrol' || state === 'recover' || (state === 'guard' && body.position.x !== HOME);
    sprite.paint(body.position.x, floor, side, state, phase, reduced, stride, walking, impactDirection);
  }
  return { body, advance, rest, takeHit, paint, get defeated() { return state === 'defeated'; } };
}
