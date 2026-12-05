# Delta-V: Highlights Reel Script

**Status:** second draft, after the user's notes (2026-12-05). The user decided the opening, the black hole climax, silence, a different ship in different shots, and 60–90 seconds. Which weapons were cut, and which ship goes in which shot, are proposals.

This is the script for a short highlights reel of the game. It's written so the reel can be captured again whenever the game changes. Each shot says what we see, how to stage it, and what the game shows on screen. When a feature changes, update its shot here first, then re-capture.

## The reel

- **Length [DECIDED]:** 60–90 seconds. This cut is about 78 seconds, 19 shots.
- **Frame:** 16:9, captured from the running game at 1920 × 1080. No overlays added afterwards: everything on screen is the game itself.
- **Titles:** the game's own expanding text (the fly-through messages), staged in-game, so the titles match the game. **No play address** [DECIDED].
- **Sound [DECIDED]:** silent for now. The game's own sounds go in when the game has them.
- **Ships [DECIDED]:** different ships in different shots, so the reel shows off the range of hulls. Each shot names its hull (the Shipyard's five: Dart, Standard, Corvette, Gunship, Hulk).
- **Tone:** early-80s arcade attract mode. Vector glow, fast cuts in the action, a breath before each new idea.
- **Rule:** only show what's in the build. Nothing mocked up.

## Staging notes (for whoever captures it)

- Run the dev server and drive the game from a script. The game is reachable as `window.game` in dev builds.
- **Hide the dev clutter:** the help overlay closed (H) and the dev panel shut.
- **Clean frames:** clear rocks away from a shot when they'd get in the way, and place them on purpose when they're the point.
- **Fair play:** anything the player does in a shot should be something a player could do. Staging may place the ship, rocks and jobs, set the hull, and fit or buy equipment. It doesn't fake the physics.
- **Hulls:** set each shot's hull before it starts. Mind the mounts: the Dart has only one, so fit just what the shot uses.
- A shot "holds" until the action in it lands, then cuts. The durations given are targets.

---

## Cold open [DECIDED: a quiet start]

**1. Drift (4 s)** · *Dart*
Black. Stars fade up. The ship drifts into frame, slowly turning, engines off: Newtonian, nothing pushing it.
*Stage:* ship in open space, no rocks near, a gentle spin and a slow drift across the frame.

**2. Burn (3 s)** · *Dart*
The ship snaps round and fires its main engine. The flame flares and the ship surges away, the camera chasing behind.
*Stage:* full thrust from a standstill. The camera's look-ahead should be visible as it leads the ship. The Dart is the quickest, so the burn hits hardest.

**3. Title (3 s)**
Expanding text grows out of the centre and flies past the camera: **DELTA-V**.
*Stage:* announce "DELTA-V" in the game's own expanding text while the ship coasts away.

## Act 1: Rocks

**4. First contact (5 s)** · *Standard*
A big amber rock tumbles across the frame. The pea shooter chips it, a second shot splits it into two mediums, and they spin apart.
*Stage:* one large rock placed ahead of the ship, pea shooter.

**5. Field clearance (5 s)** · *Standard*
Fast cuts. Mediums break to smalls, smalls burst in vector shrapnel, and debris burns away. The ship slides sideways with the strafe jets, still firing.
*Stage:* a small cluster of rocks; strafing while firing.

**6. The prize (4 s)** · *Standard*
A rock gives up a fragment: a sparkling diamond, rainbow glints. The ship flies through it and collects it.
*Stage:* a fragment drop near the ship (diamond, for the sparkle).

## Act 2: Weapons (cut down: three of them)

**7. Missiles (3 s)** · *Gunship*
A missile launch kicks the ship back. The blast throws rocks outwards.
*Stage:* a few rocks bunched together ahead.

**8. Shockwave (3 s)** · *Corvette*
Rippling wave fronts roll forward and shove a crowd of rocks away.

**9. Tractor beam (3 s)** · *Dart*
The beam pulls a rock in, and the light ship is dragged towards the rock too.
*Stage:* a medium rock at mid range. The Dart is the lightest, so the pull on the ship shows most.

## Act 3: Stations

**10. Station flyby (4 s)** · *Hulk*
A slow pass of a big station: trusses, solar wings, lit modules, station-keeping thrusters puffing. A rock bounces off the shield; the shield pulses and crackles. The Hulk lumbers past in the foreground.
*Stage:* HALCYON (the largest). Lob a rock at the shield as the camera passes.

**11. Docking (5 s)** · *Hulk*
The big ship eases in nose-first. The station takes control: the cyan guidance beam, "STATION CONTROL // DOCKING", and the latch.
*Stage:* a slow, lined-up approach to a port so the auto-dock takes over.

**12. Job Centre (3 s)**
The station menu: the Job Centre board with a mix of jobs: a heavy package, a capture, a scan, one marked VOLATILE, one with a fine.
*Stage:* hold the board long enough to read one line.

## Act 4: The jobs

**13. Heavy haul (4 s)** · *Dart*
The ship undocks with a heavy package already on the grapple, a solid bar behind it. The package outweighs the little ship: it swings round in a wide arc and drags the Dart about.
*Stage:* a heavy package job, a turn and burn just after undocking. (The board warns it's heavy for this ship.)

**14. Rescue (5 s)** · *Corvette*
An astronaut floats ahead. The tractor reels them in and locks them on: **GRAPPLE ATTACHED: ASTRONAUT**. A cut to the countdown on another one running out: **ASTRONAUT DEAD**.
*Stage:* two takes. A capture grabbed in time; then a timed capture left to expire.

**15. Handle with care (4 s)** · *Gunship*
A volatile package on the bar. The pilot pushes too hard: the outline glows amber, then red, sparks crackle, "VOLATILE: EASE OFF"... and it goes up. The ship is caught in the blast.
*Stage:* a volatile heavy package, hard manoeuvring until it goes critical.

## Act 5: The strange stuff

**16. Space rift (4 s)** · *Corvette*
A flickering tear. A lightning bolt strikes the ship and it jumps a short way: **RIFT JUMP**.
*Stage:* the ship parked within bolt reach of a rift until a bolt hits.

**17. The black hole (8 s)** · *Standard* [DECIDED: the climax]
The centrepiece. The swirl and the black core. The ship faces it, scanning, the violet fan sweeping. The engine flickers as the pilot feathers reverse thrust against the pull. The bar under the ship fills and the countdown grows out: **5... 4... 3... 2... 1... SCAN COMPLETE**. Then the ship burns away from the edge.
*Stage:* a black hole scan from about 700–900 wu, held by tapping reverse (it can be done: see DESIGN §8.4; the distances there are for the Standard). The tension is the point: let it get close to the core before the scan lands.

**18. Out of time (4 s)** · *Hulk*
Another event, left too long: it spins up, collapses to a point as a ring rushes in, and flashes out: **BLACK HOLE COLLAPSED**. Hard cut to black.
*Stage:* a timed scan left to expire, the ship watching from a safe distance.

## End card

**19. Sign-off (4 s)**
Black. **DELTA-V** grows out and flies past the camera one last time. Fade out.

---

## Cut from this version

- Rapid pea shooter and homing missiles (cut for length; either could swap in for one of the three weapons).

## Not in the reel yet (add as they're built)

- The anomaly push, and the artifact recovery bonus.
- In-game sound, when it arrives.
- Planets and gravity slingshots, enemy ships, mission progression, reputation.
