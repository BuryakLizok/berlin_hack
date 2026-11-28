import { icon } from './icons.js';
import portrait from '../game/milo-portrait.svg';
import baguette from './media/baguette.webp';
import banana from './media/banana.webp';
import guitar from './media/guitar.webp';

function shelfItem(name, image) {
  return `<button class="shelf-item" type="button" data-pick="${name}" aria-label="Try a ${name.toLowerCase()}"><img src="${image}" alt=""><b>${name}</b></button>`;
}

export function layout() {
  return `
  <header class="mast"><div class="mast-inner">
    <a href="#playground" class="brand" aria-label="Imagine It! playground"><span class="brand-mark">${icon('pencil', 26)}</span>Imagine It<span class="bang">!</span></a>
    <nav aria-label="Game tools"><button id="help">${icon('book', 18)}<span>Field guide</span></button><i></i><button id="sound" aria-pressed="true">${icon('sound', 18)}<span>Sound on</span></button></nav>
  </div></header>
  <main id="playground">
    <div class="intro">
      <div class="level"><span class="level-number">${icon('flag', 14)} LEVEL 01</span><span class="dot"></span> MEADOWLANDS</div>
      <h1>The Great Gap<span class="sunmarks" aria-hidden="true"><i></i><i></i><i></i></span></h1>
      <p>Help Milo cross the river with an object from your imagination.</p>
    </div>
    <div class="desk"><section class="play-column" aria-label="Game board">
      <div class="game-frame">
        <div class="scene-wrap"><div id="game" tabindex="0" role="group" aria-label="Meadowlands puzzle board"></div><span class="scene-state" id="scene-state" role="status"><i></i> Build mode</span></div>
        <div class="playbar"><div class="game-actions"><button type="button" class="action run" id="run">${icon('play', 15)} Run puzzle</button><button type="button" id="retry" class="quiet">${icon('reset', 16)} Reset</button></div><div class="turns"><button id="turn-left" aria-label="Rotate object left" title="Rotate left (Q)" disabled>${icon('rotate', 17)}</button><button id="turn-right" aria-label="Rotate object right" title="Rotate right (E)" disabled>${icon('rotate', 17)}</button></div></div>
      </div>
      <div class="milo-note"><span class="avatar" aria-hidden="true"><img src="${portrait}" alt=""></span><div><span class="small-label">MILO SAYS</span><p id="caption" aria-live="polite">“I can see the flag! Any ideas for a bridge?”</p></div></div>
    </section>
    <aside class="workshop" aria-labelledby="work-title">
      <div class="work-head"><span class="tool-stamp">${icon('wand', 21)}</span><h2 id="work-title">Imagination Lab</h2></div>
      <div class="work-body"><div class="energy-line"><span>${icon('energy', 15)} Energy</span><b id="energy">— / 10</b></div><div class="meter" id="meter" aria-hidden="true"></div>
      <form id="idea-form"><label for="idea">What do you imagine?</label><div class="idea-wrap"><textarea id="idea" placeholder="A long, crusty baguette…" maxlength="100" rows="2" required></textarea><button type="button" id="mic" title="Record an idea" aria-label="Record an idea">${icon('mic', 17)}</button></div>
      <div id="preview" hidden></div><button class="action create" id="create" type="submit">${icon('wand', 18)} <span>Imagine it!</span></button><button type="button" class="cancel" id="cancel" hidden>Cancel &amp; use idea shelf</button></form>
      <div id="feedback" role="status"></div><details id="placed" hidden><summary id="active-name"></summary><p id="active-prompt"></p><p id="active-geometry"></p><label><input type="checkbox" id="show-outline"> Show collision outline</label></details>
      <div class="shelf"><div class="shelf-heading"><span class="small-label">IDEA SHELF</span><span class="rule"></span></div><div class="shelf-items">${shelfItem('Baguette', baguette)}${shelfItem('Banana', banana)}${shelfItem('Guitar', guitar)}</div></div></div>
    </aside></div>
    <footer><div class="keys"><span>${icon('cursor', 14)} Drag to place</span><span><kbd>Q</kbd><kbd>E</kbd> Rotate</span><span><kbd>←</kbd><kbd>→</kbd> Move</span></div><button id="stats-button" class="stats-link">${icon('chart', 15)} Puzzle stats <span id="total-attempts"></span></button></footer>
  </main>
  <dialog id="panel"><button class="close" aria-label="Close dialog">${icon('x')}</button><div id="panel-inner"></div></dialog>`;
}
