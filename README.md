# Imagine It!

**Your imagination is your inventory.** I’m Liza, building this solo browser game for the F13 track at BIG BERLIN HACK. Milo needs to cross a gap. Describe an everyday object, place its drawing across the banks, and start the simulation. The outline, angle and position determine how it balances.

![Milo and a prepared baguette positioned across the meadow river](docs/imagine-it/gameplay.webp)

[Watch a 21-second rehearsal](docs/imagine-it/gameplay-preview.mp4) showing a failed placement, a retry with the same drawing and a successful crossing. The recording uses the prepared sketchbook.

## Run the game

Use Node.js 22.12 or later and npm. From the repository root:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. A fresh install starts with a playable sketchbook of prepared drawings. To connect sponsor accounts, copy `.env.example` to `.env.local`, fill in the provider settings you have and restart the server. Both development and production read that file on the server. Never prefix a secret with `VITE_`, which exposes it to client code.

For the production build:

```sh
npm run build
npm start
```

The production server serves the game and its API together at `http://127.0.0.1:4173`. Use `HOST` and `PORT` for a different bind address or port. Use HTTPS for microphone input on a hosted origin. `IMAGINE_IT_DEMO=1` forces prepared/local behavior for rehearsals.

## What powers a round

| Component | Responsibility |
| --- | --- |
| Browser game | Vite and JavaScript modules render the scene and controls. Matter.js runs rigid-body physics. The game builds collision geometry from the object's visible silhouette, with poly-decomp available for concave shapes. |
| F13 Espresso | The server requests a single SVG from model `espresso`, sanitizes it and checks that it renders. The game uses it for both the visible piece and collision geometry. Prepared sketchbook drawings are authored examples and are labeled separately. |
| Google Gemini | The configured model (default `gemini-4-hydrogen`) interprets a player's object request within a bounded schema. Application rules validate the result and price the object. |
| Gradium | Provides speech input and Milo's voice when configured. The typed path and captions are available during the same round. |
| ClickHouse | Stores attempt data and powers gameplay statistics when configured. Local rehearsal counts come from actual play in the running server. |
| Aikido | The event calls for a scan of the submission repository and a final report. Connecting the account and collecting the report require external access. |

## Verification

```sh
npm test
npm run build
npm run test:e2e
```

The completed verification run passed **13 server/geometry tests and 9 browser tests**. Chrome exercised a failed placement, a successful crossing with the same object after reset, keyboard and touch interaction, refresh recovery, cancellation, a refunded unusable drawing and synthetic microphone input. Authenticated F13, Gemini, Gradium and ClickHouse calls, physical-phone testing, and the Aikido report are still pending.

The browser suite starts the production server itself in prepared mode. On macOS it uses installed Google Chrome when available. For a fresh environment, install Chromium with `npx playwright install chromium`. The browser tests exercise the game and the actual local API together. A prepared-mode run exercises the game mechanics independently of sponsor credentials.

## Project documentation

- [Two-minute demo walkthrough](docs/imagine-it/DEMO.md)
- [Project brief and build plan](docs/imagine-it/BUILD_PLAN.md)
- [Hackathon rules, partner resources and Espresso reference](HACKATHON.md)
- [Codex project instructions](AGENTS.md)
