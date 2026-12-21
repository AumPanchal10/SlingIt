# FeatherFling 2D

A vibrant 2D physics slingshot arcade game built with **HTML5 2D Canvas**, **Matter.js**, **React**, and **MediaPipe Hand Landmarker** — featuring **10 destructible outdoor levels**, original cartoon birds and pigs, parallax scenery, slow-motion collapses, procedural Web Audio sound effects, and real-time webcam hand-gesture controls with full mouse backup.

## Architecture

- **`FeatherFling2DEngine` (`src/game/engine2d.ts`)**: Runs the fixed-timestep **Matter.js** physics simulation, game state machine, particle/shockwave effects, and **HTML5 2D Canvas** rendering (`src/game/renderer2d.ts`).
- **`HandTracker` (`src/game/handTracker.ts`)**: Captures webcam frames locally and detects hand landmarks via **MediaPipe Hand Landmarker** (`@mediapipe/tasks-vision`) with pinch/open-palm gesture tracking.
- **Progress Persistence (`src/game/levels.ts`)**: Validates and stores per-level completion, stars (`0–3`), and best scores in `localStorage`.

## Quick Start

1. Make sure **Node.js 18+** is installed.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the local dev server:
   ```bash
   npm run dev
   ```
4. Open **Google Chrome** or **Microsoft Edge** at `http://localhost:3000`.
5. Click **Start Game** and allow webcam access (frames are processed locally in your browser via MediaPipe).

## Hand Gesture Controls

- **Point Index Finger**: Move the aiming cursor.
- **Pinch Thumb + Index Finger**: Grab the bird inside the slingshot.
- **Pull Hand Back / Down**: Stretch the elastic bands (watch the dotted trajectory arc, radial power arc, and power gauge).
- **Release Pinch**: Launch the bird!
- **Pinch Mid-Air**: Trigger the flying bird's special ability.
- **Open Palm (hold briefly)**: Reset your aim.

## Mouse & Keyboard Backup

- **Click & Drag**: Pull back and aim the slingshot, then release to launch.
- **Right-Click / Esc**: Cancel and reset aim.
- **Click / Space Mid-Air**: Trigger special bird ability.
- **R**: Restart the current level.
- **M**: Mute / unmute audio.

## Production Build

```bash
npm run build
npm run preview
```
