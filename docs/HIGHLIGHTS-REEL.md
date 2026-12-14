# Delta-V: Highlights Reel Script

**Status:** seventh draft (2026-12-14): the dogfight and the pirates-and-police shot replaced by two bounty fights, a lone pirate (6b) and a gang with the police (6c). Sixth draft (2026-12-10): shot 6c, pirates and police, added; side brackets and damage pips in the dogfight. Fifth draft (2026-12-08): other pilots added (a dogfight shot, and traffic in shots 7, 9 and 10), the flying made more human in the way the user described, and JOB FAILED shown at the black hole's collapse. Fourth draft was after the user saw the second recording (2026-12-05). The user decided: the black hole climax, silence, a different ship in different shots, 60–90 seconds, **things shown in the game**, **the ship never still**, **open docked and reversing out**, **a near-miss run through rocks**, **every shot moving in its own direction**, and the shot-by-shot changes marked below. Which ship goes in which shot is a proposal.

This is the script for a short highlights reel of the game. It's written so the reel can be captured again whenever the game changes. Each shot says what we see, how to stage it, and what the game shows on screen. When a feature changes, update its shot here first, then re-capture.

## The reel

- **Length [DECIDED]:** 60–90 seconds. This cut is about 120 seconds, 16 shots (over the 60–90 target: the menu sequence is long, and the two bounty fights take about 20 s).
- **In the game, not a showcase [DECIDED]:** we're not just showing the things, we're showing the things *in* the game. Every shot is the full game as a player sees it: the game's own camera and zoom, the HUD, the grid, the edge arrows and radar, and the live asteroid field all around, not an emptied stage.
- **Never still [DECIDED]:** at almost no point is a ship entirely stationary. It's always firing a booster or thruster in some direction: strafing, braking, correcting, turning.
- **Every which way [DECIDED]:** no two shots have the ship pointing and moving the same way, and never just sat pointing left to right: each shot has its own heading, real speed, and turns within it.
- **Frame:** 16:9, captured from the running game at 1920 × 1080. No overlays added afterwards: everything on screen is the game itself.
- **Titles:** the game's own expanding text (the fly-through messages), staged in-game, so the titles match the game. **No play address** [DECIDED].
- **Sound [DECIDED, from you, 2026-12-10]:** the game's own sounds, as chosen in the sound lab (docs/SOUND.md).
  - The recorder renders each shot's sound alongside its frames: every sound is scheduled at its frame's time in
    an offline render, through the same engine as the game (distance, loops, the arcade cabinet).
  - Each shot's mp4 carries its sound; the joined reel fades the sound in and out with the picture.
  - What's skipped between filmed stretches (prerolls) is silent.
- **Ships [DECIDED]:** different ships in different shots, so the reel shows off the range of hulls. Each shot names its hull (the Shipyard's five: Dart, Standard, Corvette, Gunship, Hulk).
- **Tone:** early-80s arcade attract mode. Vector glow, fast cuts in the action, a breath before each new idea.
- **Rule:** only show what's in the build. Nothing mocked up.

## Staging notes (for whoever captures it)

- **The recorder:** `tools/reel/` records the reel from this script: `node tools/reel/record.mjs` (all shots, then joined with a fade in and out), or name shots to re-record some, adding `join` to rebuild the whole reel. It needs the dev server running, ffmpeg, Chrome and playwright-core. It runs the game on virtual time and captures every frame at 30 fps, 1920 × 1080. The shots live in `tools/reel/shots.mjs`, one per shot here: when a shot changes here, change it there. Output goes to `tools/reel/out/` (not committed).
- The game has a reel mode for this (dev builds, `?reel`): no help or help hint, and the recorder can hide the HUD or the world, snap the camera to the ship at the start of a shot, and zoom (only for the opening's pull-out). Otherwise the camera's zoom stays the game's own.
- Run the dev server and drive the game from a script. The game is reachable as `window.game` in dev builds.
- **Hide the dev clutter:** the help overlay closed (H) and the dev panel shut.
- **Leave the field alone:** the asteroid field stays as the game makes it. Clear only what would hit the ship in the first moment of a shot, and add rocks where they're the point of the shot.
- **Fair play:** anything the player does in a shot should be something a player could do. Staging may place the ship, rocks and jobs, set the hull, and fit or buy equipment. It doesn't fake the physics.
- **Flying:** the recorder flies with the game's own keys, every frame: holding a velocity with the thrusters (so there are always small burns), orbiting a target while keeping the nose on it, or steering through a course.
- **A human pilot [DECIDED 2026-12-08: more human, less exact; then: "more human doesn't mean oscillating back and forth, it means over-compensating and then reacting: a few extra bursts here and there, turning slightly too far then turning back, not split-second reactions and perfect alignment every time"]:** the recorder's keys behave like a person's. Mostly clean flying: it leaves the nose alone once it's near enough, it settles for the spin a tap can actually give (no finer: holding it any closer is what starts the back-and-forth), it eases off as it closes on the heading it wants, its eye smooths out a target's little jumps (over about 0.1 s), it never holds both turn keys at once, and mid-turn it doesn't flick back against a slight excess. Each key change comes after a reaction time (about 0.04–0.09 s for turning, 0.06–0.14 s for thrust), and about one in eight *starts* is a slow one (0.22–0.38 s); letting go is never slow. Every 1.6–4 s a turn is held too long (enough to swing about 10–20° past, then brought back), and every 1.5–3.5 s a burn runs on 0.12–0.28 s and is trimmed. The nose and the velocity being held drift a little. (The black hole's back-and-forth on the jets is that shot's own feathering, which the user liked, and stays.) Its own random numbers, so the game's rocks and jobs play out as staged. Steadier in two shots where it has to be: the near miss (0.6) and the rescue (0.8). Staging may ease other rocks off a collision course while the pilot recovers (shot 1).
- **No oscillating in ordinary flying [DECIDED 2026-12-08; relaxed the same day]:** flying about (travelling, flying off, recovering from a knock, lining up a shot), the pilot doesn't turn left-right-left-right, cycling from one side to the other. Overdoing a turn and bringing it back once is human; a run of back-and-forth is not. **But slight oscillation is fine when dogfighting, or when fighting to control the ship while scanning, particularly the black hole** (the user: "it just feels like that hard rule is breaking the demo"). The recorder logs the turn keys and prints a WARNING for any run of 4 or more alternating presses, each within 0.6 s of the last, except in the shots marked as allowed (the two bounty fights, the rift scan and the black hole). A warning is something to look at, not a hard stop: judge it by eye.
- **One zoom [DECIDED 2026-12-08]:** the camera's zoom is the game's own, the same in every shot; only the opening pulls out from close in. The recorder checks it on every frame and reports any shot where it changes.
- **Reputation and achievements:** each shot starts with reputation high enough for any job (so the board's locks are down to the ship). **No achievements in the reel** [DECIDED 2026-12-08]: nothing unlocks while it's recorded, so no pop-ups.
- **Hulls:** set each shot's hull before it starts. Mind the mounts: the Dart has only one, so fit just what the shot uses.
- A shot "holds" until the action in it lands, then cuts. The durations given are targets.

---

## Cold open [DECIDED: open docked, reversing out]

**1. Undock (14 s)** · *Standard*
It opens close in on the ship, docked at KESTREL, and the camera pulls out into the game's own view as the HUD comes up [DECIDED]. In the middle of the field, rocks drift in and bounce off the shield; it pulses and crackles where they hit, and the station's thrusters puff as it holds station. The ship backs out of the port on reverse thrust and a rock slams into it, knocking it spinning. The pilot **brings it back under control**, swings the nose on to the rock and **shoots it to pieces** [DECIDED], then burns away. The title grows out and flies past the camera: **DELTA-V**.
*Stage:* docked at KESTREL with a few rocks set on courses into the shield, timed to hit while the ship backs out. Start zoomed in on the ship with the HUD hidden (the station menu hidden too) and ease out to the game's zoom over about 3 s, bringing up the HUD as it arrives. Undock and hold reverse; a medium rock comes in from the side, off screen, on a course for where the ship will be (trimmed while it's still off screen). Whatever hits the ship first is the rock it then turns on: kill the spin and the drift, nose on, fire until it bursts (and a moment longer at the nearest piece, if it's already pointing at one), then burn away. Announce "DELTA-V" once the rock is in pieces.

**2. Near miss (6 s)** · *Dart*
Flat out up and to the left through a cluster of big rocks [DECIDED: bigger, closer]: the ship threads the gaps, swinging and strafing through an S, rocks sliding past close enough to touch.
*Stage:* a slalom of large and medium rocks placed along the ship's line, just clear of it (70 wu), and a few mediums crossing just behind it. Steered with the game's keys at speed.

## Act 1: Rocks

**3. First contact (5 s)** · *Standard*
A big amber rock tumbles past. The ship swings round it at speed on its jets, nose on the rock, the cannon chipping at it until it splits into two mediums that spin apart.
*Stage:* one large rock near the ship; the ship orbits it, keeping its nose on it, firing.

**4. Field clearance, and the prize (6–7 s)** · *Standard* [DECIDED: the tritium, not a separate diamond shot]
Mediums break to smalls, smalls burst in vector shrapnel, and debris burns away. The ship strafes across the cluster, still firing. A rock gives up a fragment of tritium, and the ship turns and flies through it to collect it.
*Stage:* a small cluster of rocks; strafing across them while firing, then chasing down the tritium (only tritium drops in this shot). It flies at the tritium at a closing speed that falls off as it gets near, so it doesn't overshoot. The shot holds until it's picked up. Staging eases rocks off a collision course with the ship.

## Act 2: Weapons (cut down: two of them)

**5. Missiles (3 s)** · *Gunship*
Sliding down past a bunch of rocks, nose swinging to keep on them, a missile launch kicks the ship back. The blast throws rocks outwards; a second follows.
*Stage:* a few rocks bunched together; the ship sliding past as it fires.

**6. Shockwave (3.5 s)** · *Corvette* [DECIDED: at speed into a cluster]
Moving fast, straight at a crowd of rocks: rippling wave fronts roll out ahead and shove them out of the way. Other rocks fill the rest of the screen, off to the sides and behind the ship [DECIDED].

## Act 2½: Other pilots

**6b. Bounty: a lone pirate (about 7 s)** · *Corvette* (homing missiles and rapid cannon) against a *Standard* [DECIDED, from you, 2026-12-14: a single bounty fight, in place of the dogfight]
Off to the right, among a scatter of rocks, the pirate you hold a bounty on, tagged **BOUNTY** in red, prowls its area, the red dashed edge of the **PIRATE AREA** curving across behind it. The Corvette slides in from the left; the homing lock snaps on to the pirate (an enemy ship, so it's the first thing locked) and a missile streaks in and bursts on it. The pirate turns and fights, and the Corvette switches to the rapid cannon, circling it and trading fire round the rocks; still flying after five seconds, it's back to the missiles to finish it. It goes up: **BOUNTY: +144 CREDS**, then **JOB DONE**, and the Corvette flies on.
*Stage:* a bounty job held on that one pirate (the game's own job, made as the Job Centre makes them, with the staged ship as its pirate; no "job taken" message). The pirate's shield starts well down (25), as if from an earlier scrap, so the fight's over inside the shot (as shot 13 stages your ship). When hit, it always fights rather than running (a roll in the game), holding off and strafing. A full load of cannon ammo. The Corvette circles it at about 350 wu, nose on it (leading it), firing when lined up. The shot runs until a couple of seconds after the pirate goes (7–12.5 s: how long the fight takes varies from take to take). Staged too: it doesn't break off and run; and still flying after five seconds, the Corvette goes back to the missiles.

**6c. Bounty on a gang, with the police (about 9 s)** · *Gunship* (homing missiles), a police *Gunship*, and three pirates (two *Standards* and a *Dart*) [DECIDED, from you, 2026-12-14: a bounty against a gang with the police involved, in place of the pirates-and-police shot]
Ahead and to the right, the gang you hold a bounty on, each tagged **BOUNTY**, in their pirate area (its dashed edge curving across the picture). They turn on you as you come in. A police ship on patrol, lights flashing blue and red, passes to the side and comes in on your side. The Gunship goes after them one at a time with homing missiles, each locking on to the nearest of the gang, bursts going off among them; bounties come up as they fall (**BOUNTY: +155 CREDS**), and if the police get one first, **NO BOUNTY**.
*Stage:* a bounty job held on the three (as in 6b). Their shields start down (20), so it's settled inside the shot. They're set attacking you; the police ship is on patrol, passing about 700 wu to the side, and joins as police do. A good load of homing missiles (16). The Gunship circles its current target at about 420 wu, nose on it, firing a missile when lined up (about one a second). The shot runs until a couple of seconds after the first bounty you collect (9–14 s). Which of them you get and which the police get varies from take to take; in the recorded take you got two.

## Act 3: Stations

**7. Docking (5 s)** · *Hulk* [DECIDED: sliding in sideways on the manoeuvring jets]
The big ship, well off to one side of the port's axis and pointing a little off it, slides across sideways on its manoeuvring jets, turning in as it goes so it's manoeuvring into the station's space, braking into line, and the station takes control: the cyan guidance beam, "STATION CONTROL // DOCKING", and the latch.
Other pilots about their business [DECIDED 2026-12-08: other ships in the reel]: a Gunship sits docked at the next port along, and a Standard undocks from the port beside it and heads off.
*Stage:* the ship about 480 wu to the side of the port's axis, its nose about 30° off the axis and drifting across, turning into line as it closes; flown with the game's keys to a point just in front of the port, slowing to a crawl so the auto-dock takes over.

**8. Armoury and Job Centre (17 s)** [DECIDED: shop, fit, then take a job, like a player]
The station menu, played on the keyboard at a player's pace. It holds on the **Armoury** for a second, then goes in, steps down past the hardpoints to the weapons shelf and on to the **MISSILE LAUNCHER**, **buys it** and **fits it** to the empty hardpoint. Then back out and down to the **Job Centre**: a mix of jobs (a heavy package, a capture, a scan, one marked VOLATILE, one with a fine). It **steps down the board a couple of rows**, reading, to the one job this ship can take, and **takes it** [DECIDED].
*Stage:* 2,400 creds; a board with exactly one job this ship can take, at least two rows down. Keys a beat apart (about 0.4–0.6 s, a little uneven), with longer looks after buying, fitting and taking the job.

## Act 4: The jobs

**9. Heavy haul (5.5 s)** · *Dart* [DECIDED: held a second longer]
The ship undocks with a heavy package already on the grapple, a solid bar behind it. The package outweighs the little ship: it swings round in a wide arc and drags the Dart about.
Off to the side, another pilot (a Corvette) comes in through KESTREL's shield for its other port.
*Stage:* a heavy package job, a turn and burn just after undocking. (The board warns it's heavy for this ship.) The arriving pilot starts just outside the shield, to the side, heading in.

**10. Rescue (5 s)** · *Corvette* [DECIDED: no "ASTRONAUT DEAD"; closer, more rocks, a hold after]
Rocks all round. An astronaut floats close ahead, drifting and turning, for a second before the beam reaches out. The ship closes in, braking, and the tractor reels them in and locks them on: **GRAPPLE ATTACHED: ASTRONAUT**. The shot holds a moment as the ship swings away with them [DECIDED].
Off to one side another pilot, in a Dart, is mining a rock, its shots flashing on it.
*Stage:* the astronaut about 430 wu ahead, drifting and turning; the ship creeping in; the tractor on from about 1.3 s; rocks scattered round, clear of the line in; about 2 s after the grapple. The miner works a rock on the far side from the line in, so its shots go away from it.

**11. Comet (4.5 s)** · *Dart* [DECIDED: a comet capture]
A comet streaks up and to the right, its blue ion tail and curving gold dust tail streaming behind it. The Dart comes up from behind and below, matches its speed, and the tractor reaches out and pulls it on: **GRAPPLE ATTACHED: COMET**. Away together, the tails swinging round behind.
*Stage:* a comet capture job, the comet placed just ahead and above, flying at its own speed; the Dart behind and below, a little faster, closing in on the jets with the tractor on. Rocks all round, moving along with the shot, clear of the chase [DECIDED].

**12. Handle with care (4 s)** · *Gunship*
A volatile package on the bar. The outline glows amber, then red, sparks crackle, "VOLATILE: EASE OFF"... and it goes up. The ship is caught in the blast.
*Stage:* with the current numbers no ship can strain a towed heavy package past its g-limit by thrust, so the shot starts with the package already strained (glowing, sparking, "VOLATILE: EASE OFF") and a big rock knocks it to pieces: "HEAVY PACKAGE EXPLODED".

**13. Ship destroyed (5.5 s)** · *Standard* [DECIDED: ship destruction and escape pod]
Down and to the right, the shield gone and the hull on its last point (the red alert behind), the ship swings its nose about, firing. A big rock comes in from the side and hits it: the ship blows apart and **SHIP DESTROYED** grows out and flies at the camera, then **ESCAPE POD LAUNCHED**. The escape pod pops out and drifts off, its beacon blinking; the screen fades to black, and the shot cuts there, before the station menu comes up [DECIDED].
*Stage:* an escape pod fitted to the last hardpoint and something in storage; shield at 0 and hull at 1; a large rock on a course to hit the ship from the side about 1.4 s in, from the side away from the pod so the pod drifts clear. Cut as soon as the screen is black. Rocks all round (on the far side from the incoming rock, behind and well ahead), clear of the ship's line [DECIDED].

## Act 5: The strange stuff

**14. Space rift (4.5 s)** · *Corvette* [DECIDED: scanner on, from above and to the right]
A flickering tear. Above and to the right of it, the ship works back and forth across that corner on its jets, scanner on the rift, the violet fan sweeping; a lightning bolt strikes the ship and it jumps a short way: **RIFT JUMP**.
*Stage:* the ship scanning the rift from within bolt reach until a bolt hits.

**15. The black hole, and sign-off (11 s)** · *Standard* [DECIDED: the climax; one black hole shot; 2 s of scanning, then it collapses]
The centrepiece. The swirl and the black core, with rocks clearly in orbit round it, others swinging round and **spiralling in**, and more falling in from the far side, each going with a pulse of energy from the core [DECIDED]. The ship faces it, sliding round it on its jets, the engine flickering as the pilot feathers reverse thrust against the pull, then scanning, the violet fan sweeping: **5... 4... 3...**. After **2 seconds of scanning** the black hole runs out of time [DECIDED]: it spins up, collapses to a point as a ring rushes in, and flashes out: **BLACK HOLE COLLAPSED**, then **JOB FAILED** [DECIDED 2026-12-08: the reel shows the mission failing]. Then, as that message clears, **DELTA-V** grows out and flies past the camera one last time, alone and in the middle of the screen, the only DELTA-V on screen (the HUD's corner title is hidden for it) [DECIDED]. Fade out.
*Stage:* a timed black hole scan (fails if late) from about 700–900 wu, held by tapping reverse (it can be done: see DESIGN §8.4; the distances there are for the Standard). Rocks on circular orbits for its pull, three orbiting at about half that speed (so they swing round and fall in), and a few on the far side drifting in: four go in before the collapse (at about 2.1, 3.1, 3.7 and 3.8 s). The scan starts about 2.2 s in; when the countdown calls 3 (2 s of scanning), the job's clock is set to run out, so the game collapses it (at about 4.2 s). Once it has collapsed the pilot lets go of the controls and drifts for a split second (0.4 s), then turns away from where it was and flies off [DECIDED 2026-12-08] (the clearest heading roughly away, up to about 350 wu/s, rocks eased off its course). In the game the big text names the event and JOB FAILED goes on the HUD line (DESIGN §8.3), so in the reel JOB FAILED is announced as the game's own growing text once "BLACK HOLE COLLAPSED" has cleared. The title is announced once that has cleared in turn (the game stacks its messages, so it would otherwise start on the line below).

---

## Cut from this version

- The dogfight (a miner shot at turns on you) and pirates and police (two pirates jump a miner; you look on): replaced by the two bounty fights [DECIDED, from you, 2026-12-14].
- Rapid cannon and homing missiles as shots of their own (cut for length; both are now seen in the bounty fights, 6b and 6c).
- The quiet drift-and-burn opening (replaced by undocking).
- The diamond shot (the tritium pickup in shot 4 replaces it) [DECIDED].
- The tractor beam on a rock [DECIDED].
- A separate out-of-time shot (the black hole now collapses in the scanning shot) [DECIDED].
- The station flyby [DECIDED].
- "ASTRONAUT DEAD", the second take of the rescue [DECIDED].
- The separate end card on black (the title now comes up over the collapse) [DECIDED].

## Not in the reel yet (add as they're built)

- The anomaly push, and the artifact recovery bonus.
- In-game sound, when it arrives.
- Planets and gravity slingshots, aliens, mission progression, reputation. (Pirates, bounties and police: in, shots 6b and 6c. Posse jobs: not yet.)
