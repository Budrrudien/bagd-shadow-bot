# Don't Drop the Bag — Shadow Simulation Bot

A JavaScript experiment exploring how far an automated agent can push the score in *Don't Drop the Bag* (BAGD Arcade) by mirroring the game's physics in a parallel shadow simulation.

> **Disclaimer:** This project was built purely as a technical experiment to study browser game mechanics, deterministic PRNG state, and theoretical score ceilings—not for leaderboard abuse.

## How It Works
Instead of reading pixels from the screen, the script runs a lightweight 60 Hz shadow simulation alongside the live game:
1. **Seed Capture & State Mirroring:** Intercepts the initial run seed and replicates platform generation, gravity, jump velocities, and camera scroll math.
2. **2-Ply Lookahead Pathfinding:** Uses `simulateToPlatform` and `countReachableNext` to test candidate jumps before committing, avoiding dead ends.
3. **Heuristic Scoring:** Balances upward climbing speed (staying ahead of the rising camera) with high-value item pickups (`lemon`, `tag`, `crisp`).
4. **Automated Special Chaining:** Dispatches `Space` key events when the crew charge hits 3—while holding off if a Golden Tag 2× multiplier is already active so multipliers chain back-to-back instead of overlapping.

## Iteration Log & Results
Each version solved a specific bottleneck discovered during live testing:

| Version | Key Change | Result |
| :--- | :--- | :--- |
| **v11** | 60 Hz loop, basic survival | **852** — character sat too low and got caught by the rising camera |
| **v12** | Auto-dispatched `Space` for crew specials | Added automated power activation |
| **v13** | Climb-first scoring weight + anti-camera-drop penalty | **11,231 → 22,013** — hit the game's hard **36,000-tick** (10 min) cap |
| **v14** | Smart 2× special chaining + safe-zone item hunting with `UMAR` | **25,383** (371 items) — hit the **36,000-tick** cap with higher points/tick |

## Key Technical Lessons
* **Browser Tab Throttling:** Switching tabs (e.g., to YouTube) throttles `requestAnimationFrame` in Chrome, causing the shadow simulation's accumulator loop to drift out of sync with the live game.
* **Engine Limits:** The game enforces a hard 36,000-tick limit (10 minutes at 60 FPS), shifting optimization from *survival time* to *points per tick*.

## How I Built This
This was an **AI-assisted project**. I used AI to help generate and refine the JavaScript implementation and physics math, while I drove the testing, diagnosed failure modes (camera pacing, tab-throttling desyncs, multiplier overlap), directed each iteration, and validated the results.
