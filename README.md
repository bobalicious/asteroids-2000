# asteroids-2000

A vector-style space shooter with momentum-based flight. Just for fun. See [DESIGN.md](DESIGN.md).

## Run

```sh
npm install
npm run dev      # http://localhost:5173
```

`npm run build` typechecks and builds to `dist/`.

## Code layout

| Path | What |
|---|---|
| `src/data/shipDef.ts` | The ship's geometry: vector shapes, thruster nozzles, collider, gun muzzle |
| `src/sim/` | Simulation, no rendering: `flight.ts` (flight model), `game.ts` (world, gun, asteroid splitting, collisions, particles), `ship.ts`, `tuning.ts` (every feel constant) |
| `src/render/renderer.ts` | Vector renderer: glow, phosphor trails, camera, HUD, scanner |
| `src/ui/devPanel.ts` | Dev panel (backtick): tuning sliders and presets |
| `src/core/` | Vectors, wrap-around space, SAT collision, keyboard → actions |
