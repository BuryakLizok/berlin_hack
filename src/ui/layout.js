import { demoNames } from '../../shared/demo-names.js';
import { icon } from './icons.js';

const demoEffects = {
  bridge: 'Cross gaps',
  'fire wand': 'Cast fireballs',
  trampoline: 'Bounce higher',
  torch: 'Light nearby stone',
  flashlight: 'Aim a beam',
  sword: 'Strike up close',
  rock: 'Throw and retrieve',
  banana: 'Pin as foothold',
};

const previews = import.meta.glob('../../server/demo-art/*.svg', {
  eager: true, query: '?url&no-inline', import: 'default',
});
function demoPreview(name) {
  const filename = name.replaceAll(' ', '-');
  return previews[`../../server/demo-art/${filename}.svg`];
}

export function layout() {
  return `<main id="stage" aria-label="Dream Knight">
    <div id="game" tabindex="0" role="group" aria-label="Dream Knight game world"></div>
    <div id="level-complete" role="status">Level complete</div>
    <span id="rift-status" class="visually-hidden" aria-live="polite" aria-atomic="true"></span>
    <aside id="drawing-queue" aria-label="Drawing queue" hidden>
      <span class="queue-title">Drawing queue</span>
      <ol aria-live="polite" aria-relevant="additions removals"></ol>
    </aside>
    <div id="restart-veil" aria-hidden="true"></div>
    <div id="restart-ring" aria-hidden="true">
      <svg viewBox="0 0 52 52" fill="none">
        <circle cx="26" cy="26" r="22" fill="#101b20" fill-opacity=".92" stroke="#53635e"/>
        <circle id="restart-arc" cx="26" cy="26" r="22" pathLength="100" stroke="#f1cc8e"
          stroke-width="3" stroke-linecap="round" stroke-dasharray="100" stroke-dashoffset="100" transform="rotate(-90 26 26)"/>
      </svg><kbd>R</kbd>
    </div>
    <button id="hardcore-toggle" type="button" role="switch" aria-checked="false"><span aria-hidden="true"></span>Hardcore</button>
    <button id="controls-toggle" type="button" popovertarget="controls-guide" aria-label="Controls">${icon('book', 15)} Controls <span aria-hidden="true">⌄</span></button>
    <aside id="controls-guide" popover="auto" aria-label="Game controls">
      <dl class="keyboard-guide">
        <dt>Move / jump</dt><dd><kbd>←</kbd><kbd>→</kbd> / <kbd>↑</kbd> or <kbd>Space</kbd></dd>
        <dt>Move drawing</dt><dd>Click and drag</dd>
        <dt>Pin / release</dt><dd>Hold <kbd>H</kbd> 1 second</dd>
        <dt>Equip / drop</dt><dd><kbd>E</kbd> / <kbd>Q</kbd></dd>
        <dt>Use weapon</dt><dd>Aim, then <kbd>F</kbd></dd>
        <dt>Mute microphone</dt><dd><kbd>M</kbd></dd>
        <dt>Delete drawing</dt><dd>Select, hold <kbd>R</kbd> 1 second</dd>
        <dt>Restart round</dt><dd>Deselect, hold <kbd>R</kbd> 2 seconds</dd>
      </dl>
      <dl class="touch-guide">
        <dt>Move / jump</dt><dd>Tap the arrows</dd>
        <dt>Move drawing</dt><dd>Touch and drag</dd>
        <dt>Pin / release</dt><dd>Select, hold the pin for 1 second</dd>
        <dt>Equip / drop</dt><dd>Tap the hand</dd>
        <dt>Use weapon</dt><dd>Tap the attack button</dd>
        <dt>Mute microphone</dt><dd>Tap <kbd>M</kbd></dd>
        <dt>Restart round</dt><dd>Say “new round”</dd>
      </dl>
      <section class="summon-guide" aria-labelledby="summon-title">
        <h2 id="summon-title">Ready to summon</h2>
        <p>Say “spawn” and an item name.</p>
        <dl class="item-effects">${demoNames.map(([name]) => `<dt><img src="${demoPreview(name)}" alt="" width="30" height="16">${name}</dt><dd>${demoEffects[name]}</dd>`).join('')}</dl>
      </section>
    </aside>
    <div id="mic" role="status" aria-label="Voice status" data-state="loading" data-muted="false">
      <span class="mic-muted" aria-hidden="true">${icon('micOff', 19)}<kbd>M</kbd></span>
    </div>
    <div class="voice">
      <p id="player-caption" aria-label="Your words" aria-live="off" dir="auto"></p>
      <p id="caption" aria-live="polite" aria-atomic="true"></p>
      <button id="voice-start" type="button" hidden>Enable voice</button>
    </div>
    <div class="movement" role="group" aria-label="Movement controls">
      <button id="move-left" type="button" aria-label="Move left">${icon('right', 20)}</button>
      <button id="move-right" type="button" aria-label="Move right">${icon('right', 20)}</button>
      <button id="touch-mute" type="button" aria-label="Mute microphone" aria-pressed="false">M</button>
      <button id="touch-pin" type="button" disabled aria-label="Hold to pin drawing" aria-pressed="false">${icon('pin', 20)}</button>
      <button id="grab" type="button" aria-label="Equip or drop a weapon">${icon('hand', 21)}</button>
      <button id="touch-attack" type="button" data-role="equipment-action" hidden aria-label="Use equipped weapon">${icon('spark', 21)}</button>
      <button id="jump" type="button" aria-label="Jump">${icon('right', 20)}</button>
    </div>
  </main>`;
}
