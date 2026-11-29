# Dream Knight

**A voice-controlled physics platformer.** Say “spawn a bridge” and a wooden span drops through a red crack in the ceiling. Catch it by one end, swing it across the abyss, and walk Vesper over your drawing. A beetle is waiting at the flag.

[![Play Dream Knight in your browser](https://img.shields.io/badge/PLAY-Dream_Knight-9de0d0?style=for-the-badge&labelColor=193c40)](https://play-dream-knight.onrender.com/)
[![Event · Big Berlin Hack](https://img.shields.io/badge/EVENT-Big_Berlin_Hack-f2ce8d?style=flat-square&labelColor=44362b)](HACKATHON.md)
[![Track · F13 Espresso](https://img.shields.io/badge/TRACK-F13_Espresso-c3aff5?style=flat-square&labelColor=352d49)](docs/dream-knight/DEMO.md)

[![A summoned bridge drops from the ceiling. Vesper crosses the abyss and fires his wand at the beetle.](docs/dream-knight/screenshots/gameplay.gif)](https://play-dream-knight.onrender.com/)

I’m Liza. I built Dream Knight solo for the F13 track at BIG BERLIN HACK. I wanted the shape you ask for to matter. A drawing has weight, pivots where you grab it, and can become the surface that carries you across.

## Your first crossing

1. **Speak.** Open the game, allow microphone access, and say **“spawn a bridge.”** Your words appear as live captions. You can interrupt Vesper or ask **“what do you need?”**
2. **Build.** Drag the bridge across the gap. Grab near the middle to keep it level or near an end to let it swing. Hold **H** for one second to pin it, even in midair.
3. **Fight.** Say **“spawn a fire wand.”** Walk up to it, press **E**, aim with the mouse, and press **F**. Land three hits on the beetle, then touch the flag. If you fall, the crack drops you back into the cave.

### Two ways to see the cave

The game opens with the belfry lamps lit. Flip **Hardcore** at the top left and only Vesper and the ceiling crack glow. A torch casts a warm pool of light. A flashlight throws a narrow beam you can aim across the gap. Switching modes keeps your drawings in place.

![Hardcore mode with a summoned torch lighting the stone around Vesper](docs/dream-knight/screenshots/hardcore-torch.jpg)

### What can I summon?

| Say | What happens |
| --- | --- |
| **“Spawn a bridge”** or **“spawn a banana”** | Span the gap with a plank or pin the curved fruit as a foothold. |
| **“Spawn a trampoline”** | Jump on it for a higher bounce. If the microphone hears “trampling,” Vesper understands. |
| **“Spawn a torch”** or **“spawn a flashlight”** | Drag the light where you need it. |
| **“Spawn a sword,” “spawn a rock,”** or **“spawn a fire wand”** | Swing the blade, throw and retrieve the rock, or cast fireballs. |
| **“Spawn a purple watering can”** | F13 draws a custom SVG. Its silhouette becomes its collision shape. |

The eight saved items skip the drawing queue. The rift glows and rumbles for a second before each drop. Five are saved F13 drawings. I illustrated the bridge, torch, and flashlight locally. Custom requests appear in the side queue while they load, and summoning costs zero energy.

<details>
<summary><strong>See the in-game controls and illustrated summon library</strong></summary>

![The Controls menu showing keyboard bindings and previews of the eight saved items](docs/dream-knight/screenshots/summon-library.jpg)

| Action | Keyboard or mouse |
| --- | --- |
| Move · Jump | **← / →** · **↑** or **Space** |
| Move a drawing · Pin or release | Drag from any point · Hold **H** for one second |
| Equip · Use · Drop | **E** near a weapon · **F** to use · **Q** to drop |
| Delete a drawing | Select it and hold **R** for one second |
| Restart the level | Deselect, then hold **R** for two seconds, or say **“new round”** |
| Mute or unmute the mic | **M** |

On touchscreens, drag with a finger and use the on-screen movement, pin, equip, and attack controls.

</details>

## From microphone to game object

| Component | Its job in the game |
| --- | --- |
| **Gradium** | Streams speech to live captions over a same-origin WebSocket. Its Jesse voice speaks Vesper’s lines. The game can fall back to browser speech for playback. |
| **Gemini** | Helps interpret unfamiliar requests. The server validates the result and assigns gameplay properties. Local rules handle common commands. |
| **F13 Espresso** | Draws custom objects as SVGs. The server sanitizes and checks the art, then caches it for repeat summons. Each summon gets its own physical piece. |
| **Matter.js** | Turns the visible silhouette into a rigid body. Concave shapes use poly-decomp. Vite and JavaScript render the painted backdrop, SVG characters, and effects. |
| **ClickHouse** | Records attempts and provides gameplay statistics when configured. A local rehearsal can use the running server’s counters. |

## Run locally

Use **Node.js 22.12+** and npm. From the repository root, run

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open the URL printed by Vite. Movement works immediately. For voice, set `GRADIUM_API_KEY` in `.env.local`. For custom art, set `ESPRESSO_API_KEY`. The [environment template](.env.example) also lists the Gemini, ClickHouse, and voice settings. Restart the server after editing them. Keep credentials server-side and leave the `VITE_` prefix for public values.

<details>
<summary><strong>Production hosting and verification</strong></summary>

```sh
npm run build
npm start
```

The production server serves both game and API at `http://127.0.0.1:4173`. Set `HOST` and `PORT` to override the defaults. Hosted deployments need HTTPS for microphone access and WebSocket forwarding for `/api/voice/stream`.

```sh
npm test
npm run build
npm run test:e2e
```

The browser suite uses controlled provider responses to test captions, summons, physics, combat, and the win condition. It uses installed Google Chrome on macOS when available. Otherwise, install Chromium with `npx playwright install chromium`. Set `IMAGINE_IT_DEMO=1` for a run with live providers disabled.

</details>

## Project notes

- [Two-minute demo walkthrough](docs/dream-knight/DEMO.md)
- [Project brief and build plan](docs/dream-knight/BUILD_PLAN.md)
- [Hackathon handbook, partner resources, and security-track reporting requirements](HACKATHON.md)
- [21-second recording of the earlier meadow prototype](docs/dream-knight/gameplay-preview.mp4)
- [Repository instructions](AGENTS.md)
