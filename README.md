# Dream Knight

[Play Dream Knight](https://play-dream-knight.onrender.com/). Allow microphone access to speak to Vesper.

I’m Liza, building this solo browser game for the F13 track at BIG BERLIN HACK. Vesper is a small moth courier trying to reach the embroidered moth flag across a cavern abyss. A beetle patrols the far flag. If it catches Vesper or he falls through the abyss, he drops back into the cave through the ceiling crack. Avoid its lunge and land three weapon hits to unlock the finish. Move with **← / →** and jump with **↑ or Space**. The cave starts with its ambient lighting. Switch on **Hardcore** at the top left to black out the cave. Only Vesper and the red ceiling crack glow. The abyss stays dark until you bring a light. Say “spawn a torch” for a pool of warm light or “spawn a flashlight” for a beam you can move. You can still summon other objects in the dark. Allow microphone access and speak while you play. You can interrupt Vesper mid-sentence. Your words appear as live captions while you speak. Vesper asks for help crossing the abyss, suggests how to use your drawings and calls out the beetle. Ask “what do you need?” for a hint. Say **“banana”** or **“draw a torch”** and pause. Keep asking for items while F13 draws. The side queue lists custom drawings while they load. For saved demo props, the ceiling crack glows red and sheds embers during the one-second wait. The rumble builds and red light washes over the surrounding stone. Both fade as the drawing emerges. Press **M** to mute or unmute your microphone. A red microphone icon means input is muted. Vesper can still speak. F13 draws the object and drops it through the ceiling crack. Grab a drawing with the mouse or a finger. It pivots around the spot you grab. Lift a plank by its end to let it swing, or grab near its middle to carry it level. With a drawing selected, hold **H** for one second to fix its position and angle, even in midair. Hold **H** again to release it. Drawings keep their summoned size. A small ring fills while pinning or releasing. On touchscreens, hold the pin in the movement controls. Open **Controls** in the top-right corner for the bindings. A long drawing can bridge the gap if both ends rest on solid ground. Dropped drawings that fall out of the cave return through the crack. Trampolines boost jumps. Torches and flashlights illuminate the stone. Beside a sword, throwable rock or magic wand, tap **E** once to equip it. Aim with the mouse and press **F** to cast a fireball or throw a rock. **F** swings an equipped sword. A thrown rock can be picked up again. **Q** drops the equipped weapon. On a touchscreen, tap the hand to equip or drop, and tap the attack button to attack. Click a drawing and hold **R** for one second to delete it. With no drawing selected, hold **R** for two seconds or say **“new round”** to clear the world. Summoning costs no energy, so you can keep experimenting in the same round.

![Vesper on the near ledge of the belfry abyss](docs/dream-knight/lantern-hollow.png)

[Watch a 21-second rehearsal of the earlier meadow prototype](docs/dream-knight/gameplay-preview.mp4) showing a failed placement, a retry with the same drawing and a successful crossing. The recording uses the prepared sketchbook.

## Run the game

Use Node.js 22.12 or later and npm. From the repository root:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Movement works immediately. Spoken demo summons require Gradium credentials. Custom drawings also require F13 credentials. To connect sponsor accounts, copy `.env.example` to `.env.local`, fill in the provider settings you have and restart the server. Both development and production read that file on the server. Never prefix a secret with `VITE_`, which exposes it to client code.

For the production build:

```sh
npm run build
npm start
```

The production server serves the game and its API together at `http://127.0.0.1:4173`. Use `HOST` and `PORT` for a different bind address or port. Use HTTPS for microphone input on a hosted origin and forward WebSocket upgrades for /api/voice/stream. `IMAGINE_IT_DEMO=1` disables live providers for tests.

## What powers a round

| Component | Responsibility |
| --- | --- |
| Browser game | Vite and JavaScript modules render the scene and controls. A painted WebP backdrop sits behind the animated SVG effects, characters and generated objects. Matter.js runs rigid-body physics. The game builds collision geometry from the object's visible silhouette, with poly-decomp available for concave shapes. |
| F13 Espresso | The server requests a single SVG from model `espresso`, sanitizes it and checks that it renders. The game uses it for both the visible piece and collision geometry. Repeat summons reuse the player’s recently validated F13 artwork, including after restarting the same level, and create a separate physical piece. Eight named demo props use bundled SVGs even on the first summon. Five use saved F13 drawings. The bridge, torch and flashlight use locally illustrated vectors. Custom descriptions can use Gemini for classification. |
| Google Gemini | The configured model (default `gemini-4-hydrogen`) interprets a player's object request within a bounded schema. Application rules validate the result and set the object’s gameplay properties. If Gemini is unavailable, local rules still handle ordinary summons and send them to F13. |
| Gradium | Streams microphone audio through a same-origin WebSocket and returns live word updates in a dedicated player caption above Vesper’s dialogue. An utterance ends after a pause. Object requests enter the drawing queue. Background conversation can be ignored. Gradium’s Jesse voice speaks Vesper’s dialogue. If Gradium audio fails, the game tries the browser’s speech voice. |
| ClickHouse | Stores attempt data and powers gameplay statistics when configured. Local rehearsal counts come from actual play in the running server. |
| Aikido | The event calls for a scan of the submission repository and a final report. The connected account scans the GitHub repository. This local revision has no matching Aikido report. |

## Verification

```sh
npm test
npm run build
npm run test:e2e
```

The browser suite uses controlled provider responses to exercise recording, captions, generation and world interactions. On macOS it uses installed Google Chrome when available. Elsewhere, install Chromium with `npx playwright install chromium`. Live sponsor checks require the server environment above.

## Project documentation

- [Two-minute demo walkthrough](docs/dream-knight/DEMO.md)
- [Project brief and build plan](docs/dream-knight/BUILD_PLAN.md)
- [Hackathon rules, partner resources and Espresso reference](HACKATHON.md)
- [Codex project instructions](AGENTS.md)
