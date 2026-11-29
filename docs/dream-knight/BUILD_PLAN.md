# Dream Knight

**Your imagination is your inventory.** I’m Liza, building a browser puzzle game for the F13 track. A player speaks or types an everyday object, receives an F13 drawing of it, then places and rotates that drawing to help Milo cross a gap. My judges’ conversation confirmed interest in the idea and in individual vector modules. This document records the original scope, including the early energy-budget design. In the playable build, every summon is free. The [README](../../README.md) records the implemented game and verification results.

![Early concept board showing a banana bridge, a cat rescue and a wobbly tower](concept-board.png)

*Concept art supplied with the project brief. The three scenes illustrate possible levels. Playable assets will come from actual Espresso responses.*

## What the first build must prove

Give two players the same gap and let each invent a different way across. The strongest shot for the demo is the point of contact: a long baguette spans both banks while a curved object tips or catches on the edge. A judge should be able to explain why an attempt succeeded by looking at the drawing. The main technical risk is converting an arbitrary SVG into a fair collision shape. The main product risk is spending most of the round waiting for the first object.

The design has a clear precedent in Scribblenauts. The specific claim to demonstrate is that an individual drawing generated from the player’s words becomes the physical tool they use. The intended audience is casual puzzle players who want to invent things without drawing assets or writing code. Evidence for the user need would be a first-time player inventing an object, discovering why it failed and choosing to try again. [Precedent cited by the supplied brief](https://www.nintendo.com/en-gb/News/2013/January/Imagination-rules-in-Scribblenauts-Unlimited-on-Wii-U-and-Nintendo-3DS-the-game-without-limits-702027.html)

## Scope for one solo build

| Deliver in the first playable version | Add only after a reliable rehearsal |
| --- | --- |
| One crossing level, Milo, two banks, a visible goal, a fall zone and immediate reset | Cat rescue, stable tower or a second challenge |
| Typed request and optional push-to-talk, editable transcript, single rigid object per generation | Other languages, special object behaviors, multiplayer or an editor |
| Preview the interpreted object and energy cost, generate, drag and rotate while paused, run the simulation | Food-only challenge, additional materials and more elaborate scoring |
| Reuse a generated object across retries, preserve its provenance, caption and mute Milo’s reaction | A gallery of player solutions or novelty statistics once enough real attempts exist |

The browser, React, TypeScript, Node and Matter.js are proposed defaults. Static platforms and interface elements are authored in the app. Physics determines success. A balloon or bicycle is a rigid prop until an explicit mechanic gives it another behavior.

## Runtime and partner responsibilities

| Partner | Work in the application | Verification for the demo |
| --- | --- | --- |
| F13 Espresso | Send a single side-view object description from the server with labels and photo disabled. Retain the SVG and its provenance. | Show the prompt, returned art and the same art interacting with the banks. |
| Gemini | Convert the player’s words into a supported category, material and size. Validate output and compute energy in app code. Generate a short reaction from the observed outcome. | A live request affects the object that is created. Record the actual model in the README. |
| Gradium | Push-to-talk transcription and spoken reactions. Keep keyboard input, editable text, captions and mute available. | A spoken suggestion becomes a module, followed by a captioned reaction to the result. |
| ClickHouse | Record request and attempt events, keyed by session, level, attempt and object. Query completed attempts and object types. | Completing a real round changes a visible count once. An empty dataset displays zero. |
| Aikido | Connect the submitted repo, review findings and fix applicable issues. | Capture the actual final report with counts and categories for the submission. |

F13, Gemini, Gradium and ClickHouse each have a runtime role, so the four-technology plan stands independently of how the organizers count Aikido. Side-challenge entry and evidence requirements are a separate matter. [Event rules and side challenges](../../HACKATHON.md#side-challenges)

## Build order and acceptance

1. **Test the silhouette first.** Request a long baguette, curved banana and irregular guitar. Record prompt, duration, SVG size, visible background, orientation and geometry result. Sanitize the SVG, normalize its coordinate system and extract a simplified outline. For concave shapes, test decomposition and compare a collider overlay with the visible edges. If a banana rolls on invisible space inside its curve, fix the geometry before adding levels. Keep honestly labeled approximate shapes for recovery. [Matter.js body creation](https://brm.io/matter-js/docs/classes/Bodies.html)
2. **Finish one level with a saved F13 module.** Place, rotate, simulate, cross or fall, then retry. Give the player simple movement controls and keep the world paused while arranging. Check illustrated and physical contact on both banks, plus a fall and reset. A retry keeps the module and restores the starting scene.
3. **Connect live creation.** The server owns keys, validates the interpreted specification and reserves energy once per request. Track pending, ready, failed and cancelled states. Release a failed reservation, ignore late cancelled results and reuse cached modules without double-charging. Queue generations within Espresso’s documented limits. Test bad input, delayed response and repeated clicks. Label newly generated and prepared modules visibly. [Espresso reference](../../HACKATHON.md#f13-espresso-api)
4. **Close the partner loop.** Add voice, reactions and real analytics. Text input continues to work without a microphone. Delayed audio or analytics must leave the physics controls responsive. Verify supported partner accounts and deployment settings before depending on them. Begin Aikido scanning as soon as the submission code exists.
5. **Package the judged experience.** Run a fresh setup, document dependencies, exact models, required environment variable names, run/test commands and known limits. Verify the deployed or locally presented browser on the intended device. Capture a clean two-minute walkthrough and rehearse the five-minute finalist version. Keep optional levels behind these checks.

## Demo timing

| Two-minute recording | What to show |
| --- | --- |
| 0–15 seconds | Show the gap and Milo. Explain the challenge in one sentence. |
| 15–40 seconds | Speak one object, show its interpreted description and start a genuine generation. |
| 40–85 seconds | Drag and rotate the module. Show a failed placement, reset and cross. If generation is pending, use an explicitly labeled earlier F13 module. |
| 85–110 seconds | Show how the actual outline mattered, Milo’s reaction and the attempt count changing. |
| 110–120 seconds | State who it is for and point to the playable build and public source. |

For the finalist stage, invite an audience suggestion and leave time for its result. Benchmark before promising live turnaround. The guide allows a 300-second timeout. The two-minute recording has no room to assume any particular generation time. Sponsor guidance on prepared objects is pending.

## Points to settle with people on site

| Ask | Question in Ukrainian |
| --- | --- |
| F13 — demo format | Поки генерується предмет від судді, чи можна показати раніше згенерований F13-предмет із чіткою позначкою? Що має спрацювати наживо? |
| F13 — usable shapes | Чи маєте приклад запиту й SVG для одного предмета збоку, без фону й тіні? |
| F13 — judging priority | Що для вас переконливіше: один рівень, де форма предмета змінює результат, чи кілька головоломок? |
| F13 — player value | Який доказ врахуєте за «реальну проблему»: чи достатньо показати, як людина сама створює ігровий предмет без малювання й коду? |
| Organizer — submission | Де окремо позначити F13 і сайд-челенджі Gemini, Gradium, ClickHouse та Aikido? Чи можна подати одну гру на всі п’ять і куди додати докази? |

## Source reconciliation

The input was the 28 November project brief, its original concept board, two illustrated excerpts from the Espresso guide and two reference PDFs. Both supplied Markdown copies are identical. The complete original bundle is retained locally under the ignored private event materials directory. The board above is original concept art. The two other images reproduce examples from pages 7–8 of the sponsor guide.

The [event handbook](../../HACKATHON.md#submission-and-finals) includes the competition and registration sources omitted from the shorter event capture. **Sunday 29 November at 14:00 CET is the project submission and competition opt-in deadline. €10,000 is the first-place main prize. F13 separately advertises €2,500.** Sponsor feedback on the concept does not establish acceptance of a fallback demo or enrollment in side challenges.
