# Dream Knight demo

**Pitch.** “What would you invent to cross this hollow? Say it, drag the drawing into place, and try it.”

1. Move Vesper with the arrow keys. Jump with Up or Space. On a phone, use the arrows and jump button.
2. Allow microphone access. For the dark cave demo, turn on **Hardcore** at the top left. Say “spawn a torch” or “spawn a flashlight” to reveal the cave. Then ask for a bridge. Watch the glowing crack above the near bank. When the game hears a saved summon, red light spreads across the stone and the rumble builds through the one-second pause. Both fade when the drawing drops. Only custom drawings appear in the side queue. A saved item can drop while a custom drawing is still loading.
3. Drag the bridge across the abyss so its ends rest on the ledges. Grab it near one end to swing the other end down, then lift near its center to place it across the ledges. For a floating platform, hold the drawing over the gap and keep **H** down for one second. Hold **H** again to let it fall. For an equipment demo, summon a wand, approach it, tap **E** once to equip it, aim at the beetle with the mouse, and press **F**. Vesper points the wand forward and a fireball flies straight from the crystal. Press **Q** to drop it.
4. Move and jump across the objects. Land three hits on the beetle with a sword, thrown rock or wand fireball. Each hit interrupts its attack. Touch the flag to finish and hear Vesper’s reaction. If Vesper falls into the abyss or the beetle catches him, watch the ceiling crack. He drops from it onto the starting bank for another attempt.
5. To delete one item, click it and hold **R** for one second. For a fresh demonstration, say “new round.”

## Fast demo summons

These eight named drawings ship with the game. If speech recognition hears “spawn a trampling,” Vesper summons the saved trampoline. Speech recognition still listens for your words, but a matching request skips both cloud classification and SVG generation. Each summon drops a separate physical piece from the crack. The wand, trampoline, sword, rock and banana are saved F13 outputs. The bridge, torch and flashlight are locally illustrated SVGs. A custom description such as “a purple banana with golden stripes” requests a new F13 drawing.

| Say | Show the judges |
| --- | --- |
| “Spawn a bridge” | Drag the plank across the gap and walk over it. “Spawn a plank” also works. |
| “Spawn a torch” | Drag the flame into a dark corner for a warm pool of light. |
| “Spawn a flashlight” | Grab the casing and tilt it to aim the beam. |
| “Spawn a trampoline” | Land on the springy top for an extra-high jump. |
| “Spawn a fire wand” | Equip with **E**, aim with the mouse and press **F** to cast repeatedly. |
| “Spawn a sword” | Get close to the beetle and press **F** to swing the equipped sword. |
| “Spawn a rock” | Equip, aim and press **F** to throw. Pick up the same rock to throw it again. |
| “Spawn a banana” | Grab one end to swing the curved prop, then hold **H** for one second to pin it as a small foothold. |

For one short run, summon a torch, bridge and fire wand. Continue summoning the other objects in the same round.

## Artwork check

For the archived baguette, Gemini kept the requested food, color and diagonal scoring in the specification. F13 returned five drawable SVG elements. All five survived sanitization. Rendering the original and sanitized files at 480 pixels wide produced identical RGBA pixels. The saved baguette visibly has three scoring marks even though the prompt asked for five. The board uses the vector artwork and derives a separate collider from its silhouette.

[Exact player prompt, Gemini classification and F13 request](f13-baguette.json) · [Playable F13 artwork](f13-baguette.svg)

## Submission evidence

The server records object-assisted attempts and reads statistics from ClickHouse when configured. For a security-track submission, attach the Aikido report for the exact revision submitted. The existing GitHub scan covers a different revision from this local build.
