# Design Document — *Delta-V* (working title)

> **Status:** Living document. Started 2026-12-04.
> Every feature below is tagged so we can see what is settled and what is still up for debate:
>
> - **[DECIDED]**: agreed, build to this
> - **[PROPOSED]**: a suggested default; build to it unless someone objects
> - **[OPEN]**: needs a decision (see [§14 Open Questions](#14-open-questions))
> - **[LATER]**: a good idea, parked until after the current phase
>
> Change the tag when a decision is made and add a line to the [Decision Log](#15-decision-log).

---

## 1. The Pitch

**A rock-breaking space shooter with real momentum and a loud neon-vector look.**

You fly a small ship that drifts, slides and spins through a large, scrolling field of asteroids, debris, enemies and gravity wells. The ship flies on proper momentum, so the skill is in the piloting: thrust, brake, strafe, swing round a planet, fire.

It should look like a late-70s/early-80s vector display that has been given colour and far too much energy. Everything is glowing lines. Rocks crack into neat polygon shards. Explosions are big and silly: bursts of lines and pixels, screen flashes and shockwaves. Nothing looks realistic.

Between missions you spend credits to upgrade your ship. You bolt on engines, weapons and gadgets, and each one changes how the ship looks, how heavy it is and how it handles.

### Design Pillars

These are the tests every feature has to pass:

1. **Flying is the fun.** Moving the ship around should feel good with nothing else on screen. If a feature gets in the way of that, the feature loses.
2. **Momentum is honest.** The ship has mass and inertia. You can read what it is doing and predict where it will go. Assists (auto-stop, orbit lock) are tools you choose to fit, not invisible help.
3. **Readable chaos.** The screen can be noisy and over the top, but you must always be able to pick out your ship, the threats and the things you must not shoot.
4. **Your ship, your build.** Upgrades are choices with trade-offs (mostly mass against capability), and you can see them on the ship.
5. **Quick to try things.** It is a fun project. Tuning values are data, a tuning panel is always one keypress away, and experiments are cheap.

### Influences (feel, not copying)

| Influence | What we take from it |
|---|---|
| Classic vector arcade shooters | Line-art look, splitting rocks, a lone ship among drifting debris |
| Neon "2000-era" arcade remakes | Colour, glow, particle storms, screen-filling explosions, energy |
| Side-scrolling defend-the-planet shooters | A world bigger than the screen, scanner/radar, rescue-and-protect objectives |
| Cave-flying gravity games | Gravity, inertia, tethered cargo you have to carry and deliver |
| Vectrex-style hardware | Sharp lines, slight phosphor glow and trails |

This is an original game. We borrow the genre and the look, not any specific game's name, art, levels or audio.

---

## 2. What Makes It Different

| Classic rock-shooter | This game |
|---|---|
| Single-screen, wraps at the edges | **Large world, no screen wrap.** The camera follows the ship, but the ship can move off centre. Each scenario sets its own world edges: a large-scale wrap, a wrap in one direction or open space |
| Rotate + forward thrust only | **Four control axes:** forward thrust, reverse thrust, strafe, rotate |
| Ship dies on any contact | **Shields.** Collisions drain shield and **bounce you off** according to the shapes involved |
| Fixed ship | **Modular ship.** Engines, weapons and gadgets add mass and change handling and appearance |
| One mode | **Missions:** clear rocks, clean up debris, protect satellites, capture and deliver with a tether |
| Flat space | **Gravity bodies:** planets with pull, orbiting debris, slingshots |

---

## 3. Look & Feel

### 3.1 Visual Style **[DECIDED]**

- **Everything is a vector line.** Ship, rocks, enemies, HUD and text (a custom vector font) are all line segments. No filled sprites and no textures.
- **Colour.** A saturated neon palette on pure black. Each type of thing gets its own colour so the screen is readable:
  - Player ship: **cyan / white**
  - Hostiles: **red / magenta**
  - Asteroids and neutral debris: **amber / yellow**
  - Protected objects (satellites, cargo): **green**, with a do-not-shoot marker
  - Pickups and credits: **white / gold**, pulsing
- **Glow.** Lines get a soft bloom. Brighter things glow more.
- **Persistence and trails** **[PROPOSED]**: a faint phosphor afterglow (the previous frame fades out instead of clearing at once). It can be turned off.
- **Optional CRT flavour** **[LATER]**: subtle scanlines, a slight barrel curve and flicker.

### 3.1a The Font **[DECIDED direction, from you, 2026-12-19; the design OPEN]**
- An **LCD-style font** for **all the game's text**, built from **one catalogue of parts** (segments with angled ends, dots, triangles): every character is a list of parts, so they're consistent, and the look is tweaked by tweaking the parts and regenerating. Parts may overlap or cross where a real LCD couldn't; new parts are fine for characters that need them, in keeping with the LCD feel.
- **Outlined segments**: drawn as outlines in flight; **filled in** (still with the angled ends) in the options and station menus.
- Icons the LCD can't easily draw keep their own look (not all the iconography is replaced).
- The font lab and the files: docs/FONT.md. First pass: 16-segment-style characters with extras (the slanted A, the V, a slashed zero, full diagonals, corner triangles). **In the game** (2026-12-19): all its text but the dev panel; outlines in flight, filled in the menus.

### 3.2 Explosions & Juice **[DECIDED in spirit, details OPEN]**

Over the top, never realistic:

- **Shatter:** a destroyed object's outline breaks into its separate line segments. Each segment flies off spinning and fades.
- **Spark bursts:** dozens to hundreds of short, bright line-particles with additive blending.
- **Shockwave rings:** expanding vector circles or polygons.
- **Pixel confetti:** square "pixel" particles mixed in for the Vectrex-meets-rave effect.
- **Screen shake, hit-stop (a freeze of a few frames on big kills) and full-screen flashes** for large events.
- **Score pop-ups:** "+250" in vector text, flying up from the kill.
- Small hits get a small effect. Big kills get a big one.

### 3.3 Thruster Visuals **[DECIDED]**

Every manoeuvre shows on the ship:

- Each thruster draws a small **vector flame**: flickering lines that point out of the nozzle. Their length scales with the thrust being produced.
- Main engine: a long, layered flame. Reverse and strafe thrusters: short puffs.
- Rotation shows as paired puffs on opposite corners.
- Auto-stop and orbit-lock firing should be visible too, so the player can see the assist working.
- **[PROPOSED]** Thrusters leave short-lived exhaust particles in world space, so your path leaves a faint trail.

### 3.4 Camera **[PROPOSED]**

- The world is much larger than the screen. The camera follows the ship but **does not pin it to the centre**:
  - The ship can move freely inside a central **deadzone**, roughly the middle 30–40% of the screen.
  - The camera **lags behind the ship [DECIDED]**, so as you move the ship drifts towards the edge of the screen it's heading for. (Was a look-ahead; the dev panel can still set either.)
  - The camera moves with smoothing (spring/damper), never a hard lock.
- **[OPEN]** Dynamic zoom: pull out at high speed or near large bodies?
- **Scanner/radar:** a minimap strip or circle showing the wider world (rocks, enemies, objectives, planets).

### 3.5 Audio **[DECIDED direction, 2026-12-10; the sounds themselves OPEN]**

The full design, the catalogue of every sound, and the sound lab are in **docs/SOUND.md**.

- **8-bit at heart, higher fidelity:** synthesised live (Web Audio, no files), layered, filtered, in stereo.
- **Sparse until it gets busy:** quiet flying is quiet; a battle piles up, and overwhelming is good.
- **By distance:** sounds out in the world fade with distance, and loud ones (sirens, explosions) carry off the screen.
- **Variation:** every play is a little different (collisions, explosions, shield hits, scrapes).
- **Big, deep and booming** through an arcade machine's speaker, not pew-pew; **shields are electric** (crackle and sizzle).
- **No music.**

---

### 3.6 Presentation **[DECIDED direction; details OPEN]**

- **Where it stands:** the game engine itself is in line and working well. It's really the **typeface and HUD** that aren't quite right yet.
- **Pretty much exclusively vector graphics.** So a **vector-based typeface** is needed for all text. (The Delta-V font, §3.1a.)
- **Messages fly at you:** messages expand out so you effectively **fly through them**, and they're behind the camera before they disappear.
- **Numbers:** drawn in vectors, in **LCD style**.
- **Overall feel:** a general **early-80s digital** feel to the whole thing.
- Station looks: see §7.6. Ship looks: see §5.12.

---

## 4. Core Loop

```
 ┌──────────────┐     ┌──────────────┐     ┌────────────────┐
 │  Choose      │────▶│  Fly mission │────▶│  Earn credits  │
 │  mission     │     │  (shoot, fly,│     │  + score       │
 └──────────────┘     │   deliver)   │     └───────┬────────┘
        ▲             └──────────────┘             │
        │                                          ▼
        │                                 ┌────────────────┐
        └─────────────────────────────────│ Hangar: buy /  │
                                          │ fit / tune     │
                                          └────────────────┘
```

- **In mission (minute to minute):** fly, manage momentum, shoot, avoid collisions, complete the objective.
- **Between missions:** spend credits, refit the ship, take a test flight.
- **[OPEN]** Structure: a campaign of hand-made missions, endless procedurally generated sectors, or both? See Q-G1.

---

## 5. The Ship

### 5.1 Flight Model **[DECIDED: Newtonian, PROPOSED: specifics]**

- Top-down 2D rigid body with **position, velocity, angle, angular velocity, mass and moment of inertia**.
- **[DECIDED] Newtonian physics in a vacuum.** There is no drag. The ship keeps drifting forever until you counter-thrust. Anything that damps drift is a player-controllable upgrade (see §5.4), never built in.
- Forces come from **thrusters**. Acceleration = total thrust ÷ total mass, so a heavier ship is slower to start, stop and turn.
- **[DECIDED] Rotational inertia:** rotation also has momentum. Once started, a spin carries on until you counter-rotate. A rotation damper is a player-controllable upgrade (see §5.4).
- **Speed cap** **[PROPOSED]**: a soft cap (thrust fades out near the cap) to keep things readable and the camera manageable.

### 5.2 Control Axes **[DECIDED]**

| Axis | Base strength | Notes |
|---|---|---|
| Forward thrust (main engine) | **Strong** | The main way to move |
| Reverse thrust (retro) | Weak, about 30–40% of forward | Braking without turning round |
| Strafe left/right (lateral) | Weaker than reverse, about 20–30% of forward | Sidestep, fine positioning |
| Rotate | Moderate | Turn rate depends on rotational inertia |

The strengths above are starting points for tuning, not final values.

### 5.3 Controls **[DECIDED: keyboard only; PROPOSED: key layout]**

Old school: **keyboard only**. No mouse aiming, no gamepad. The ship points where you rotate it. Thrust keys are on/off, which suits keyboard play.

| Action | Key |
|---|---|
| Forward / reverse thrust | W / S |
| Rotate left / right | A / D (or ← / →) |
| Strafe left / right | Q / E |
| Fire primary | Space |
| Fire secondary | Left Shift |
| Auto-stop (parked idea, §5.6) | X (hold) |
| Orbit lock (parked idea, §5.5) | F (toggle), R / T to shrink / grow the radius |
| Damper toggles (parked idea, §5.4) | 1 = rotation damper, 2 = drift damper |
| Tuning panel (dev) | ` (backtick) |

### 5.4 Ideas: Bays, Systems & Assists **[IDEA — not in current build]**

> Taken out of the build on 2026-12-04 so we can find the core fun first. They were tried in the first prototype; none of the details below are decided.

#### Bays, systems and assists
- Assists would be add-ons you fit, not standard equipment. They would use the ship's real thrusters, so:
  - they are only as good as your engines,
  - you can see them working,
  - they add mass.
- The first prototype had the hull carry **mount points / bays**, with assists fitted into "system bays". It used 3 system bays for 4 assists, so you couldn't fit everything.
- **[OPEN]** Do we want bays at all? How many? Is there a real distinction between "systems" and "assists"? See Q-S5.

#### Rotation damper and drift damper
- From Q-F2 and Q-F1: player-controllable upgrades, not built in.
- Rotation damper: stops the spin when you let go of rotate.
- Drift damper: bleeds off drift when you aren't thrusting.
- The first prototype had both switchable on and off in flight (keys 1 / 2).

### 5.5 Ideas: Orbit Options **[IDEA — not in current build]**

Two distinct options. **Orbit lock on objects** is the more advanced of the two; **orbital drift** is the simpler one.

#### Orbit lock (on objects)
- Lock onto a target object (an asteroid, a planet, an enemy) and set a radius.
- Strafe moves the ship *around* the target instead of sideways in a straight line, and the thrusters correct to hold the radius.
- The ship turns to face the target (from Q-F4).
- The first prototype showed a dashed circle for the orbit and a tether line to the target.

#### Orbital drift
- From the original idea: centre on a point, set a radius and rotate around it. Simpler than orbit lock.
- **[OPEN]** What exactly separates orbital drift from orbit lock? See Q-F10.

#### Open questions
- **[OPEN]** How do you increase and decrease speed round the orbit while locked? See Q-F9.
- **[OPEN]** How do you change the radius while locked: forward/reverse, separate keys, or both? See Q-F4.

### 5.6 Ideas: Auto-Stop Options **[IDEA — not in current build]**

- Hold a button to bring the ship to a standstill using the fitted engines. From Q-F3: how it brakes depends on the engines installed.
- Braking styles tried in the first prototype:
  - **Hold attitude:** brake with the retro and strafe thrusters while keeping your facing and aim.
  - **Flip and burn:** turn round to point the main engine against the motion, then burn. Faster with a strong main engine, but you lose your aim.
  - **Automatic choice:** the controller works out which is quicker with the current engines.
  - **Forced style:** a setting that always uses one style.
- **[OPEN]** Which of these become player options, upgrades or nothing at all? See Q-F3b.

### 5.7 Mass & Handling **[DECIDED]**

- Every component has **mass**. Ship mass = hull + all fitted modules (+ any cargo on the tether).
- Heavier ships accelerate, brake and turn more slowly, and **hit harder** in collisions.
- **[PROPOSED]** Components also have a **mounting position** on the ship. That affects the moment of inertia (weight far from the centre makes turning slower) and possibly balance. See Q-F5.
- **Cargo** (Phase 3+) adds temporary mass and changes the handling while carried. This is a big part of the fun in capture missions.

### 5.8 Engines & Thruster Configuration **[DECIDED concept, OPEN model]**

- The ship has **thrusters**, each with: position, direction, maximum thrust, mass and response (spool-up time).
- Thrusters are **assigned to control axes** (forward, reverse, strafe L/R, rotate L/R).
- **Linking engines:** one thruster can serve more than one axis, or several thrusters can be grouped to stack thrust on one axis (for example, link two strafe thrusters so you get a stronger sidestep).
- **Upgrades:** better thrusters (more power, faster spool, less mass), plus extra thrusters on new mount points.
- **[DECIDED]** How physically do we simulate this?
  - **Start abstract:** each axis has a total thrust figure built up from the modules. Simple and easy to tune.
  - **Keep the door open:** the data model stores each thruster's position and direction, so we can later move to per-thruster physics (off-centre thrust creates torque, a lopsided build pulls to one side), or a hybrid.

### 5.9 Modular Construction & Appearance **[DECIDED]**

- The ship is a **hull with mount points (slots)**. Each slot accepts certain types of module (engine, weapon, utility).
- Each module has its **own vector shape**, which is drawn at its mount point. Fitting a module changes the ship's outline.
  - Bigger engine = longer nacelle and bigger flame.
  - Cone weapon = wide emitter dish on the nose.
  - Missile pods = small boxes on the wings.
  - Auto-stop = small retro-thruster blocks on the corners.
- **[DECIDED]** You can buy different hulls. See §5.11.
- **[PROPOSED]** The collision shape stays a simplified hull polygon, plus maybe large modules, so collisions stay fair and readable.

### 5.10 Shields, Hull & Damage **[DECIDED]**

- The ship has a **shield pool**. Collisions and weapon hits drain it, and you are not killed on the first contact.
- Shield **regenerates** after a short time without damage **[PROPOSED]**.
- Collision damage is based on the **jolt**: how hard the knock is **[DECIDED]**. So a gentle nudge is nearly free and ramming at full speed hurts.
- **Damage never depends on the mass of what's hit [DECIDED, from you, 2026-12-17: "I never intended for the damage to be based on mass, just the transfer of speed... the heaviness of the ship is covered in durability by its hull"]:** the physics (momentum) moves everything by its real mass, so a heavy ship is still pushed about less; but the damage is the same for every hull. All damage: collisions, blasts (volatile packages), the shockwave, knocks to cargo. Build notes (PROPOSED): the damage is the jolt a thing of a Class 2 ship's mass (7, `refMass`) would take in the same knock, so a Class 2 ship takes what it did before, and what hit it, and how hard, still count (a big rock more than a small one). Missile blasts have their own set damage (§6).
  - ~~(Before 2026-12-17) The jolt depended on the closing speed and on both masses. Against a big rock, every hull took about the same damage at the same speed. Against smaller rocks, a heavier ship was jolted less and took less damage, and a light ship got thrown about and hurt.~~
  - Build notes: damage = (jolt − threshold) × 0.33. The 0.33 keeps a Class 2 ship hitting a big rock at about the damage it took before. Bouncing off the station shield jolts the ship by the whole bounce.
- **Bounce:** collisions resolve physically using the actual polygon shapes. Glancing blows deflect you, head-on hits bounce you back. Big rocks barely move, small ones get knocked away.
- **Once the shield is out [DECIDED]:**
  - The **hull** takes damage. The hull can take about half as much damage as the shield (was a quarter; doubled after playtest).
  - One collision can wipe out the shield and damage the hull: damage the shield can't absorb goes into the hull.
  - Each new collision after the shield is out also **destroys the engine nearest the point of contact**.
  - **Damage cooldown [DECIDED]:** after a damaging hit, no further damage (shield, hull or engines) for a short time, so there's a chance to escape.
  - When the hull is at maximum damage the ship is **destroyed**: **SHIP DESTROYED** grows out from the ship and flies towards you [DECIDED]. Without an escape pod it's **game over**, with a **Restart** button.
  - **Escape pod [DECIDED]:** a tool (§6.1), **500 creds**, that takes a hardpoint. If one is fitted when the ship is destroyed, the pod **ejects and floats away** from the wreck, with a **little puff of its jet** as it launches. It **tries to eject away from other objects**, but once launched it **interacts with them** (it bounces off rocks and pushes them) [DECIDED], then the screen **fades out**, and you're **in the nearest space station**. You have the **same ship** as before, but the **weapons and tools you had fitted are gone** (the pod too), and so is the **ammo for the weapons you had fitted**. As a **minimum you always have one cannon and 50 cannon rounds**. **ESCAPE POD LAUNCHED** flies towards you after SHIP DESTROYED, and at the station: **"THE ESCAPE POD SAVED YOUR LIFE..."** [DECIDED]. **If the pod doesn't escape a black hole, it's still game over** [DECIDED]: the pod is pulled like everything else, and if it falls into the core there's no escape. Build notes: the fade to the station waits while the pod is on a path (its orbit) into the core and not already climbing out; passing by counts as getting away. **Caught in an orbit that misses the core**, it waits only so long (**8 s**, tuning `orbitLimit`), then you're **saved** [DECIDED: a time limit, then saved]. The job's event (the black hole) stays in the world after the ship is lost, so the pod can still fall in; it's cleared when you wake up at the station. ESCAPE POD LAUNCHED is cyan; the station line is in the station screen's message list (gold).
    - Build notes (implementation choices, change freely): the pod leaves from its hardpoint at 140 wu/s on top of the ship's velocity, in whichever of 32 directions has the longest clear run (up to 900 wu) past rocks, fragments, cargo and station hulls, leaning towards outwards from its hardpoint. Once out it's a body like the others (mass 1): it collides with rocks, fragments, cargo and stations. The jet puffs for 0.45 s. The camera stays on the wreck. 3.2 s of drift, 1.2 s fade to black, 1 s fade in (dev panel: Weapons › pod). "Nearest" is nearest to where the pod went. You wake up docked, the ship fully repaired, with the cannon fitted to hardpoint 1 (from storage if you have one, otherwise a new one). What was in storage, and ammo for things that weren't fitted, are kept, as are your creds. A pod on a destroyed hardpoint doesn't work, like anything fitted there; the hit that destroys the ship doesn't also destroy a part, so it can't take the pod out with it. A held job fails ("SHIP DESTROYED: JOB FAILED"), with no fine. TAB skips the pod (there's nothing to fire); the HUD lists it as READY.
  - **Dying [DECIDED, not in the build yet]:** being destroyed takes you back to the **last station you docked at**, as you were **when you left it**: the same ship and configuration, but with **half the creds** you had then. (The build still does a full restart.)
- Build notes (implementation choices, change freely):
  - Each thruster nozzle counts as one engine (main, 2 retros, 4 RCS). A destroyed engine disappears from the ship and stops firing.
  - Thrust uses the abstract per-axis model, so a lost engine takes away its share of each axis it served (e.g. losing one retro halves reverse thrust). It doesn't add stray torque.
  - Scraping along a rock with the shield out destroys any engine the contact point passes close to (dev panel: "Scrape engine reach"), so a scrape strips engines on that side. Damage still builds up while scraping.
- Visuals: a vector shield bubble or outline flashes on impact and fades as the shield runs low. Big screen shake for big hits.
- **Part destroyed [DECIDED]:** when an engine (or, later, a mount) is destroyed, its name and "DESTROYED" appear small and red, then expand across the screen, lightening and fading.
  - Build notes: it starts just above the ship, holds for a moment, then grows to about the screen's width over 2 s, turning from red to pale pink as it fades.
- **Shield hit [DECIDED]:** an electric storm / lightning effect comes off the shield, about twice the size of the ship.
- **Alerts [DECIDED]:** a large cross pulses behind the play field (no text). Each arm is a row of bars that get shorter and thinner towards the tip: **yellow alert** when the shield is low, **red alert** when it's out. "Low" is a dev panel setting (start: below 30%).

### 5.11 Hulls **[DECIDED: 5 hulls you can buy; names, prices and numbers are placeholders]**

- There are **five hull shapes and weights** to buy at the station's **Shipyard**. They range from a **small, light, fast** hull that takes **little damage** up to a **big, hulking** one with **more manoeuvring jets** and **much more damage capacity**, but **much heavier and slower to manoeuvre**.
- Each hull's **shape and size** shows where it sits on that scale.
- **Mounts [DECIDED; name OPEN, e.g. "hardpoint"]:** each hull has mounts for weapons and equipment. Class 1 has **1**, Classes 2–4 have **2**, and Class 5 has **3**.
  - The **tractor beam** goes in a mount. It isn't a weapon and does no damage, but it lives alongside them.
  - The **cannon takes a mount** too [DECIDED].
  - **Using them [DECIDED]:** you **cycle** between the fitted items.
  - **Fitting [DECIDED]:** changed **at a station only**. Everything you've bought is **kept in storage**, and you can fit anything you own, swapping items in and out. That includes what's left over when you move to a hull with fewer mounts.
  - **No linking [DECIDED]:** mounts can't be linked to fire together. Each fitted mount is selected on its own.
  - Build notes: in the build. The Armoury lists each hardpoint (ENTER cycles what you own onto it), weapons to buy, and ammo for what you own; its diagram numbers the hardpoints and shows what's fitted. Destroyed hardpoints are repaired in the Repair Bay (15 creds, placeholder). A destroyed hardpoint's item stops working but isn't lost.
- Build notes (implementation choices, change freely). Names, prices and every number below are placeholders:

  | Hull | Price | Mass | Shield | Hull | Engines | Thrust / reverse / strafe (wu/s²) | Turn (°/s²) |
  |---|---|---|---|---|---|---|---|
  | Class 1 Dart | 150 | 4 | 80 | 45 | 7 | 380 / 140 / 100 | 320 |
  | Class 2 Standard (start) | 100 | 7 | 100 | 50 | 7 | 296 / 104 / 74 | 236 |
  | Class 3 Corvette | 300 | 12 | 120 | 60 | 9 | 230 / 88 / 66 | 175 |
  | Class 4 Gunship | 600 | 20 | 130 | 90 | 11 | 170 / 68 / 58 | 125 |
  | Class 5 Hulk | 1000 | 34 | 145 | 135 | 14 (twin mains) | 120 / 50 / 48 | 85 |

  - **Bigger hulls, bigger shields [DECIDED, from you, 2026-12-13]:** on the higher hulls, **25% of the hull strength is moved onto the shield**, so they last as long as before, with proportionally more of that time with the shield up (Corvette was 100 shield / 80 hull, Gunship 100 / 120, Hulk 100 / 180). Build note (PROPOSED): "the higher ships" read as Classes 3–5; the Standard keeps the standard 100 shield. **The Dart: 80 shield, 45 hull [DECIDED, from you, 2026-12-13]** (was 100 / 25). Other pilots' ships have the same shields as yours (police ×1.5 on top). The Shipyard shows each hull's shield.

  - Class 2 is the ship from before, and you start in it.
  - The extra engines are extra pairs of side manoeuvring jets. Only the front and rear pairs also turn the ship; the ones in between only strafe.
  - Handling is set per hull as accelerations, so thrust and torque scale with mass. Bigger hulls also spread their mass further out, so they're slower to turn.
  - A new hull comes fully repaired, with a full shield; your ammo carries over. The old hull isn't traded in.
  - The Shipyard shows the hull under the cursor at the same scale for every hull, so the sizes compare, with its numbers. The Repair Bay sizes its diagram to the ship you're flying, and its list scrolls.
  - The dev panel's Ship sliders tune the hull you're flying. Restarting the game puts you back in Class 2.
  - Every hull takes the same damage from the same knock (§5.10, 2026-12-17); heavier hulls have more hull to lose.

---

### 5.12 Ship Types & Shipyard Building **[DECIDED direction; details OPEN]**

- **Ultimately there will be additional ships.** Ship types: **fighter**, **dart**, **corvette**, **frigate** and **hauler**.
- **The Shipyard will be extended** so you can:
  - add **wings**;
  - **beef up engines**;
  - **swap body parts** out.
- **A core body shape with additional things to add.** You should be able to make shapes that look like **80s arcade game ships**, just in vector style. Think Galaga, Galaxian, X-wings, Y-wings, Space: 1999, and the shapes of Star Wars-style corvettes. (Influences for the shapes only, not copies; see §1.)
- OPEN: what sets each ship type apart in play, how the types relate to today's five hull classes (§5.11), and how body parts, wings and engines affect handling.

---

## 6. Weapons

### 6.1 Weapons & Equipment **[DECIDED: the list and how each works; numbers are placeholders]**

Five weapons, plus the tools (equipment): scanner, tractor beam and escape pod. Each takes a hardpoint (§5.11).

| Item | How it works [DECIDED] |
|---|---|
| **Cannon** (starter) | One shot per press. |
| **Rapid cannon** | A weapon in its own right: hold to fire a stream of lighter shots. **Uses the same ammo as the cannon.** |
| **Missiles** | Powered missiles with an **area effect**. The blast **can damage you** and **knocks rocks around**. Launching **kicks the ship back** (recoil). |
| **Homing missiles** | Targets inside a **30° cone** ahead of the nose. While selected, it **always targets the first thing in the cone**; **LEFT SHIFT** switches to the next. The cone isn't drawn, only a box on the target. The **lock holds** once the target leaves the cone, **until it leaves a second, wider cone or goes out of a slightly longer range** [DECIDED 2026-12-07]. **If a missile's target is destroyed, it goes for the next thing** [DECIDED 2026-12-07]. **Can't fire with no target.** Weaker than plain missiles, with a **smaller explosion**. Guidance lasts a **limited time** before they lose the lock. They fly under the **same rules as the ship**: actually powered, visibly, turning and thrusting like a ship. Recoil as for missiles. |
| **Shockwave** | A cone-shaped wave that shoves everything ahead away and damages it up close, drawn as **rippling, wavy** fronts. Runs on an **energy bar**, not ammo: it drains while the shockwave is on; run it dry and there's a **cooldown**; the energy **fills back up once it's switched off**. |
| **Scanner** (equipment) | Not a weapon. Point it at a scan target and hold FIRE, keeping the target in the cone, until the scan completes. **No need to hold still** (§8.4). |
| **Escape pod** (equipment) | Not a weapon, 500 creds. If the ship is destroyed, you eject and wake up at the nearest station in the same ship, losing what was fitted and its ammo (§5.10). |
| **Tractor beam** (equipment) | Not a weapon, does no damage. Point it at a fragment or a **rock** and hold FIRE to pull it in. It also **grapples job objects** for capture jobs (§8.3). **Pulling a rock also pulls the ship** towards it. Drawn with a **pulling animation**. Its effect, **both the animation and the pull, fades with distance**. |

- **Controls [DECIDED]:** **TAB** cycles the fitted weapons; **SPACE** fires; **LEFT SHIFT** switches homing targets; **R** releases the grapple (build note).
- **Ammo [DECIDED]:** each weapon has its **own ammo**, bought at the Armoury, except that the **cannon and rapid cannon share** theirs. The shockwave runs on energy instead; the tractor beam uses nothing.
- **Missile damage [DECIDED]:** both kinds of missile were raised from the first placeholder numbers (see below).
- **Far more destructive to ships [DECIDED, from you, 2026-12-17; the numbers "a good start"]:** a missile blast does a set damage to a ship at its centre, **whatever the ship's mass** (falling to 0 at the edge; the push still depends on mass): **missile 150** (a whole Class 2 ship), blast radius **220** (was 170); **homing 100**, blast radius **130** (was 90). Your ship too. Before, the damage came from the blast's jolt, so it was divided by the ship's mass: a missile did 124 to a Dart, 71 to a Standard, 15 to a Hulk; a homing missile 50 down to 6.
- **Recoil [DECIDED]:** missiles (plain and homing) kick the ship back. It's an impulse, so lighter hulls are kicked harder. Other weapons have none.
- Build notes (all numbers are placeholders, on the dev panel under Weapons; damage is against asteroid hit points, where a large rock has 3):

  | Item | Price | Ammo | Numbers |
  |---|---|---|---|
  | Cannon | 60 (a spare) | 50 for 5 (shared with the rapid) | 1 damage; 4 shots in flight |
  | Rapid cannon | 250 | cannon ammo | 0.75 damage (three-quarters of the cannon's; raised from 0.5, from you, 2026-12-11), 10 shots/s, ±2° spread |
  | Missiles | 300 | 5 for 25 | engine burns 1.5 s; +4 damage on the rock it hits; blast radius 220, up to 5 damage to rocks and 150 to ships; recoil kicks a Class 2 ship back ~43 wu/s |
  | Homing missiles | 500 | 4 for 40 | lock lasts 3.5 s, then it coasts; +2 damage on the rock it hits; blast radius 130, up to 3 damage to rocks and 100 to ships; target range 1800 |
  | Shockwave | 400 | none | hold FIRE: 8 waves/s, each a 60° cone reaching 700, up to 0.5 damage and a shove point-blank, falling off with distance. Energy 100: drains 60/s (about 1.7 s of use); run dry → 3 s locked out; refills 20/s (5 s from empty) starting 0.4 s after you let go. Damage sparks come from random points on the side of each rock facing the wave, so they move about over that face |
  | Scanner | 150 | none | 1,200 wu reach, ±10°, 5 s scans; see §8.4 |
  | Tractor beam | 200 | none | ±8° beam, reach 900. Holds the nearest rock or fragment any part of which is in the beam. The pull fades in a straight line from full at point-blank to nothing at 900. A rock and the ship pull on each other with the same force (1,000 at point-blank), each moved by force ÷ its own mass: a small rock (mass 5) comes to you faster than you go to it, and a large one (mass 280) barely moves and drags you over. Fragments are reeled in (1,400 wu/s² at point-blank) without tugging the ship. Visual: rings sweep in along the beam and brighten as they near the ship; a tether with rungs reels in the target, and a ring grips it, all brighter the stronger the pull |

  - Missiles start with the ship's velocity plus a small launch push, then their own engine accelerates them. They fizzle out harmlessly when their time runs out.
  - Explosions and the shockwave don't cross the station's shield. They shove fragments but don't destroy them; a direct hit still does.
  - Damage to a ship from a missile blast is set (above), not from its jolt; the push is still the jolt. (Other blasts, a volatile package's, and the shockwave damage every ship alike too, whatever its mass (§5.10).)
  - Homing: "first in the cone" means the nearest. With nothing in the cone, it locks on to the first thing that enters it.
  - **Enemies first [DECIDED, from you, 2026-12-13]:** with an enemy ship in the cone, LEFT SHIFT **always** takes you to it (the nearest, whatever's locked now), then **cycles through the other enemy ships** there; rocks and other ships come back into the cycle once there's no enemy in the cone. Build notes (PROPOSED): an enemy is a pirate (or invader), any ship attacking you, or a ship on another side from you in a battle you're in. A missile whose target is destroyed also goes for an enemy ship ahead of it before a rock.
  - Homing lock-off: the lock drops once the target is outside a 60° cone or beyond 2,200 wu (placeholders, PROPOSED; dev panel Weapons → homing "lockOffDeg", "lockOffRange"). A missile whose target is destroyed, while it still has guidance, takes the nearest enemy ship ahead of it inside that same cone and range, or else the nearest rock; with none, it coasts.
  - Shots end visibly at the end of their range [DECIDED 2026-12-07]: over their last moment they dim and shorten, then fizzle out in a few sparks carried on along their way.
  - Shockwave: it's on while FIRE is held, as a stream of waves. Each wave hits a rock once.
  - The HUD lists the fitted weapons, with > on the selected one, and the ammo (or the shockwave's energy bar, red with a countdown while locked out). Messages such as NO AMMO, NO TARGET and RECHARGING show below.
  - New weapons go into storage when bought. The ship starts with one cannon fitted and 100 cannon ammo.

Possible later additions **[LATER]**: beam/laser, mines dropped behind you, a gravity bomb that pulls debris in, EMP.

### 6.1b Ammo **[DECIDED]**

- Ammo is **limited**, and **each weapon has its own** (the rapid cannon shares the cannon's). You start with **100 cannon shots**. With none left the weapon won't fire, and the HUD shows NO AMMO.
- Buy more at a station's **Armoury** (cannon: **5 creds per 50 shots**; the others are placeholders, see §6.1).
- **Maximum ammo [DECIDED]:** **150 cannon rounds** (shared with the rapid cannon) and **24 missiles**. Build notes: homing missiles are capped at 24 too (PROPOSED: you said "missiles"); a pack near the limit tops you up to it, and you pay only for what fits (price rounded up); full, the Armoury says so and won't sell more. The ammo line reads "YOU HAVE 130 OF 150". Tuning `station.ammoMax`.
- Build notes: Ammo belongs to the weapon type, so it stays with you when you swap what's fitted. It resets on restart.

### 6.2 Weapon Rules

- **Recoil [DECIDED]:** missiles kick the ship back (§6.1).
- **Resource [DECIDED]:** ammo per weapon (cannon and rapid cannon share); the shockwave runs on an energy bar with a cooldown when drained.
- **Slots:** each hull has 1–3 mounts (§5.11), shared by weapons and equipment such as the tractor beam. You cycle between them. See §5.11.
- **Fixed forward vs turrets:** do all weapons fire along the ship's nose, or can some auto-aim? See Q-W4.
- **Projectile inheritance:** bullets inherit ship velocity **[PROPOSED: yes]**. It is more realistic and feeds the momentum skill, but needs testing for feel.

---

## 7. The World

### 7.1 Play Space **[DECIDED]**

- Each mission takes place in a **sector** much larger than the screen.
- **The scenario decides the edges.** Possible set-ups:
  - **Large-scale wrap:** the sector wraps, but over many screens, so it never feels like the classic single-screen wrap.
  - **Wrap in one direction:** for example, a planet surface along the bottom, and the world wraps left/right. This suggests flying round a globe without simulating one.
  - **Effectively infinite:** open space. The objectives and threats keep the action in one place.
- **Never an arbitrary wall.** Any boundary is explained in the world: the walls of a cavern, a planet's surface, an asteroid belt too dense to fly through, and so on.
- **[PROPOSED]** The Phase 1 sandbox uses a large-scale wrap, so the test asteroids stay nearby.
- **World size [DECIDED]:** **5× bigger in each direction** than the first sandbox (30,000 wu across, was 6,000). It still wraps.
  - **Asteroids [DECIDED]:** the **same density as before** for now, so about 2,500 rocks (99 × 25).
  - **Respawning [DECIDED]:** each time a rock is destroyed there is a **1 in 5 chance** a new rock spawns somewhere off screen.
    - Build notes: a split counts as a rock destroyed, as well as a small rock's final break-up. New rocks are 60% large, 20% medium, 20% small: with a 1 in 5 chance that keeps the total amount of rock steady (a large rock takes 7 break-ups to clear, a medium 3, a small 1; on average each new rock brings 5, which is what it takes to trigger one more). The rock *count* still rises while rocks are being broken into pieces and falls as the small ones are cleared; that comes from splitting, not respawning. "Off screen" is at least 2,000 wu from the ship, and it stays clear of shields and other rocks. The chance is on the dev panel (Asteroids → Respawn chance).
  - Build notes: collisions are now found with a grid (only nearby bodies are compared), so the bigger field costs about the same per rock.
  - **Clusters [OPEN, to re-examine]:** after a while rocks bunch up into big clusters (at the start no rock has more than 6 others within 500 wu; after 10 minutes over 100 do). Thinning them out (some respawned elsewhere, out of sight) was built on 2026-12-08 and **removed the same day**: checking all 2,500 rocks every 2 s cost about 6 ms a time and caused a visible stutter. To look at again in the future.
- **[PROPOSED]** The scanner and camera must handle wrapping seamlessly (objects across the wrap seam are drawn on both sides).

### 7.2 Asteroids **[DECIDED]**

- Irregular vector polygons in several size classes (large → medium → small). When shot they **split into smaller pieces**, and the smallest pieces are destroyed.
- Splits inherit the parent's momentum plus a spread, and are physically simulated (they collide with each other and with you).
- **Asteroid damage [DECIDED]:** asteroids can take some damage before they split. It's not much, but a single cannon hit doesn't break the largest rock.
  - Build notes (placeholders, on the dev panel): large rocks take 3 hits, medium 2, small 1, with the cannon doing 1 damage per shot. A hit that doesn't break the rock throws sparks and flashes its outline white. Fragments still break in one hit.
- **[PROPOSED]** Variants: metallic (tougher, worth more credits), crystalline (shatter into hazardous shards), explosive (chain reactions).

### 7.3 Enemy Ships **[OPEN — TBC]**

To be designed. Starting ideas:

- **Drifter:** slow, flies straight across, fires occasional aimed shots (the classic saucer role).
- **Hunter:** fast, uses the same flight model as the player, chases and strafes.
- **Swarm:** small fragile drones that flock.
- **Miner/Harvester:** ignores you and eats asteroids (competes for credits). Annoying in a good way.
- **Carrier:** large and slow, launches swarms, can be broken apart in sections.

**[PROPOSED]** Enemies obey the same physics (mass, inertia, gravity), so you can ram them, knock them into rocks or drop them into a planet.

Other pilots (miners and couriers, who aren't enemies unless attacked) are designed in §7.7.

### 7.4 Planets & Gravity **[DECIDED concept]**

- Some sectors contain **massive bodies** (planets, moons, a black hole?) that pull on everything with gravity.
- Gravity affects the ship, debris, rocks, projectiles **[OPEN]** and enemies.
- **[PROPOSED]** Touching the surface = heavy damage and bounce (or death?), not a landing.
- Bodies can have **debris in orbit**: rings of junk that circle them and create moving hazards and targets.
- Opens up: slingshot manoeuvres, using orbit lock round a planet, luring enemies into the pull.

### 7.5 Protected Objects **[DECIDED concept]**

- **Satellites, stations, cargo pods:** things you **must not destroy**.
- They are clearly marked in green with a do-not-shoot indicator.
- Destroying one fails the mission or costs a credit penalty **[OPEN]**.
- This creates tension with area weapons (cone, explosives).

### 7.6 Stations **[DECIDED — first version in the build]**

- **Station designs [DECIDED direction; details OPEN]:** each station has a **slightly different design**, but they all look like **contemporary space station setups**. They can be **different sizes** and have **multiple docking ports**.
  - **Built from parts [DECIDED]:** a station is made of parts, and different combinations of the parts can be put together in different ways. The aim is that later a station can be **generated from a seed**.
  - Build notes: a design is a tree of parts. Each part has named sockets, and a child part plugs into a socket on its parent (`src/sim/stationParts.ts`). Each part brings its own collision shapes, lines, lights, station-keeping thrusters and any docking port, and assembling the tree puts them together. A design is plain data, so a seed generator only has to output a tree. A thruster sits on any end left empty.
  - Build notes, placeholders: six part kinds: **hub** (a round node with sockets on four sides), **module** (a capsule with lit windows), **truss** (a braced beam with sockets for wings at its middle and near its end), **solar** wing, **radiator** and **dock** (a docking adapter with a port). Each has a default length and width that a design can change.
  - **No weapons inside a shield [DECIDED 2026-12-08]:** weapons don't fire inside a station's shield, yours or another pilot's. Build notes: the cannon, rapid cannon, missiles, homing missiles and shockwave; the tractor beam and scanner are tools and still work. Firing inside one says WEAPONS OFFLINE INSIDE THE SHIELD (PROPOSED wording).
  - **More ports [DECIDED 2026-12-08]:** with other pilots docking too, the stations are **bigger with about twice the ports** (8 → 16): **one station keeps a single port**, and **the largest has 5 or 6**.
  - Build notes, placeholders: the five stations' designs (`src/data/stations.ts`): KESTREL is the original layout, now with a second port aft (**2 ports**). HALCYON is the largest, with long trusses carrying eight wings, and a forward and an aft node with three ports each (**6 ports**). MERIDIAN is small, a node and one module (**1 port**, the single-port one). TALOS is a long spine with a four-wing truss and a port at each end (**2 ports**). VESPER is a cross with a three-port forward node and a port on each side (**5 ports**; one under doubling, PROPOSED, so the largest has the most). Each grew a little (longer modules and trusses).
  - Build notes: each station's shield is sized to fit it: 45 wu beyond its structure, and at least 172 wu beyond its furthest port so there's room to line up and dock. That makes them 210–586 wu. The port in use is the one nearest the ship, fixed once the station takes you in. Its guide lights show your speed; the other ports' lights idle in amber.
- Stations have **circular shields**.
- Asteroids and other objects **bounce off** a station's shield.
- The station shows **effects reacting to the collision** as it works to **stay stationary** in space.
- **Shield hits:** the whole shield **pulses**, and an **electrical effect** crackles over the shield near the collision point.
- **The ship and the shield:** the ship passes through the shield only on a **slow approach**. Come in fast and it bounces off.
- **Approach warning [DECIDED]:** when the ship is heading towards the station too fast to get through the shield, a warning shows, in the same style as the yellow/red alerts. It shows **only** while travelling towards the station too fast.
  - **[DECIDED 2026-12-07]** It reads **DANGER** over **STATION COLLISION WARNING**, fading in and out with the danger (replacing the chevrons). The station's **landing lights pulse bright red** while it shows.
  - Made smaller [2026-12-07]: about 40% of the screen across, with STATION COLLISION WARNING larger and a clear gap below DANGER.
  - **One justified block [DECIDED 2026-12-07]:** the stripes and both lines of text are exactly the same width (flush left and right, by the letters' own edges), stacked as a rectangle, with no outlines.
  - Build notes: faint red text behind the play field, between two bands of hazard stripes that run sideways, the whole thing pulsing. All the landing lights on that station pulse red together, bigger and brighter than usual. It appears once the shield is within about 3 s at the current closing speed (dev panel "Too-fast warning").
- **Docking:** come in **slowly** towards the docking port and the **station takes control of the ship and guides it in** [DECIDED].
  - **[DECIDED]** It only takes control when the **ship's nose and the docking port are within a 60° arc** of each other, i.e. the nose points within 30° either side of the port (dev panel "Auto-dock nose arc").
  - **Redocking [DECIDED]:** after undocking there's a **5 second grace** before a station will take the ship in again.
  - Build notes: the station takes over when the ship is inside the shield, below the dock speed, and within 200 wu in front of the port. It turns the ship nose-first, lines it up on the approach, then draws it in along a cyan guidance beam, with "STATION CONTROL // DOCKING" on the HUD. Your controls are ignored until it latches. There's no way to abort mid-approach yet.
    - Reliability: while the station is pulling the ship in, nothing collides with the ship, so nothing can knock it off course. If the pull-in somehow takes longer than 10 s, the station completes the docking anyway. (Dev panel: "Redock grace", "Pull-in fail-safe".)
- **While docked:**
  - The **shield restores over time**.
  - A **full-screen station menu** appears, with sections:
    - **Layout [DECIDED: option B of the 2026-12-06 drafts]:** the Armoury and the Repair Bay put the **ship in the middle with a box for each part, a line from the box to where that part is** on the ship. The Job Centre puts the board on the left and **everything about the selected job on the right**.
    - **Armoury:** a box for each hardpoint beside the ship, saying what's on it and whether it has ammo (**NO AMMO** in red), or that it's destroyed. Under them, what's in storage. Below, three shelves: **weapons, tools and ammo**. (The name "Armoury" may change: to decide later.)
      - **Buying asks which hardpoint to fit it to [DECIDED]:** the hardpoint boxes light up gold ("FIT HERE · MISSILE LAUNCHER → STORAGE"); choose one, or keep it in storage (Esc). Whatever comes off goes into storage.
      - **Storage is selectable [DECIDED]:** each thing in storage has its own row (under the right-hand hardpoints). Choose one, then where to put it: any hardpoint (whatever is there goes into storage), or leave it in storage (Esc).
      - **Moving round it [DECIDED]:** left/right move between the hardpoints on the left and right of the ship; up/down stay on that side. (Build notes: the shelves work the same way, as columns: down off the bottom of the left hardpoints goes to the weapons, off the right ones to the ammo, and up from a shelf goes back.)
      - Build notes: ENTER on a hardpoint still swaps in what you own. Each ammo line says how much you have, or that nothing you own uses it. A hardpoint's ammo bar is full at three packs (placeholder). A destroyed hardpoint can still be fitted, as before. Ammo is 5 creds per 50 cannon shots.
    - **Repair Bay:** shows the ship with each part drawn. **Only what needs repairing gets a box**, on the side of the ship it's on, pointing at the part, with its cost (ENTER repairs it). A line under the ship counts the systems that are OK, or says there's nothing to repair.
    - **Hull:** the price **scales with the damage taken** [DECIDED]: you pay per point of hull damage repaired, so a bigger hull costs more to rebuild. (Build notes: 2 creds per point, which keeps a Class 2 full rebuild at 100 creds; a Dart costs 50 and a Hulk 360. If you can't afford the lot, it repairs as much as your creds cover.)
    - **Main engine: 20 creds** to rebuild. **Manoeuvring jets: 10 creds** each (build note: the two retro jets count as manoeuvring jets).
    - Build notes: the ship diagram colours the hull by condition (cyan, amber, red). Working engines are blue; destroyed ones are dashed red with a cross. The part whose box is selected is highlighted on the diagram, and its line turns cyan.
    - **Shipyard:** buy a different hull (§5.11).
    - **Job Centre:** jobs (§8.3). The board is a short list: a **type tag** (DELIVERY, HEAVY HAUL, CAPTURE, SCAN, each its own colour), the destination, what it is, small marks for a time limit, a warning or that you can't take it yet, and the pay. The job you hold sits at the top with ABANDON JOB under it (and its fine, if any).
      - **The selected job's detail is split into parts [DECIDED]:** a **route map** (this station, the pickup, the stops) beside the **route** steps (ticked off on the job you hold), then **time limit** (and what happens if you run out), **contract** (fines, and the creds you need to take it), **warnings** (volatile, heavy, the anomaly's effect) and **needs** (scanner or tractor beam, fitted or not).
    - **Undock.**
  - **Undocking pushes the ship slowly backwards** out of the port.
- **Placement [DECIDED]:** **5 stations**, each with **its own name**, in **fixed places**, so every game's map is the same. There may be many more later. The player **starts near one of them**.
  - Build notes: names and positions are placeholders (KESTREL, HALCYON, MERIDIAN, TALOS, VESPER), set in `src/data/stations.ts` as fractions of the world size. You start 700 wu outside KESTREL's shield, in front of its first port and facing it. The routes from KESTREL are about 5.2K, 10.0K, 12.8K and 14.7K wu.
  - Build notes: every station shows its name under its shield. Off screen, each gets an edge arrow with its name and distance (e.g. "TALOS 14.7K"); the one your job goes to is marked DELIVER, and is gold with a flashing arrow when it's the next thing to do (see §8.3). All stations show on the radar (pinned to the rim when out of range). The docking and shield rules for the ship follow the nearest station. The menu's title shows the station's name.
- Build notes (implementation choices, change freely):
  - **Look [DECIDED: 2000s solar-panel-and-capsules style]:** braced trusses with blue solar-panel wings, nodes, capsule modules with lit windows, radiator fins and docking adapters, combined differently on each station (see Station designs above). Beacon lights blink on the wing tips, red on one side and green on the other. The structure is drawn in magenta. Every part is solid.
  - The shield is a dashed violet ring that lights up and ripples where it's hit. Station-keeping thrusters on the free ends of trusses, wings and modules fire on the side away from an impact, and the station wobbles slightly before settling back.
  - Guide lights run along the port's approach. They're amber when you're too fast, **green when you're slow enough to be taken in**, and cyan while the station is docking you.
  - Bouncing off the shield, or hitting the station hull, is a normal collision, so it does damage like any other hit.
  - The ship can always leave the shield from inside, at any speed.
  - **Weapons [DECIDED]:** the player's weapons interact with the shield. Bullets are stopped by it, going in or out, and each hit sets off the shield's reaction (pulse, arcs, thrusters) on a smaller scale. Bullets also stop on the station's structure.
  - **Dev job window (dev builds only):** J opens a "Start a job" window: type (delivery, heavy haul, capture, scan), what to capture or scan, how far ahead of the ship it waits, where to deliver, a time limit (seconds, and what happens when it runs out: late pay, fail, fail + fine, or the object lost for captures) and volatile. Start job builds it to order and takes it straight away, replacing any held job without a fine, and fits a tractor beam or scanner if it needs one. There's also a button to drop the held job.
  - The menu is keyboard-driven: W/S or the up/down arrows to move, A/D or left/right to jump between groups (left from the first group goes back), Enter or Space to choose, Esc to go back. The menu is laid out for 1600×900 and scaled to fit the window (from half size up to 1.35×), with the layout stretching to the window's shape, so it fits a laptop window as well as a big screen. The job route map has chevrons (two short lines) along each leg showing the way to go. The top bar shows creds, ammo, shield and hull.
  - Tuning (dev panel "Station"): shield margin 45 wu and room in front of ports 172 wu, pass speed 120 wu/s, dock speed 60 wu/s, capture range 200 wu, capture nose arc 60°, restore 25/s, undock push 40 wu/s.

---

### 7.7 Other Pilots **[DECIDED 2026-12-08: behaviour; numbers and details OPEN; in the build]**

Other ships going about their business: miners and couriers first; pirates and aliens later (§7.3). This section is about how they behave. Anything marked PROPOSED is mine.

**The ships**
- **Any hull and loadout a player could have** (as if they had unlimited funds), **leaning towards the cheaper things**. PROPOSED: the chance of each hull and part falls as its price rises, so cheap hulls and the cannon are the most common.
- **Slower than you, generally** [DECIDED 2026-12-08]: they go about their business at an easy pace.
- **Exactly like a player ship:** the same flight model, the same damage (shield, hull, parts lost), and the same interaction with everything else (rocks, black holes, rifts, the tractor beam, missile blasts).
- **Except:** a destroyed ship leaves **nothing behind** (nothing to claim). PROPOSED: no escape pods for them.
- **Destroying one costs reputation.** Later, jobs to destroy ships will gain it instead.
- **A threat is marked** with something **pulsing red** around the ship.
- **Damaged ships show it [DECIDED 2026-12-08]:** a small **shield bar and hull bar under** a ship once it's been damaged.
- **When the damage shows [DECIDED, from you, 2026-12-10: "either always on, or only in combat"]:** PROPOSED: **only in combat** (a ship in a battle), with **always** as an option on the dev panel (Visual → Ship damage shown when). Before, it showed on any damaged ship, so it came and went.
- **Stuck in a station's crevice [DECIDED 2026-12-08]:** a ship caught in the structure is **pushed out** automatically.
- **Crowding [DECIDED 2026-12-08]:** if **more than 3 ships** are close together, **one of them picks a new destination**.
- **Someone already waiting [DECIDED 2026-12-08]:** a ship arriving at a station where **another ship is already waiting** to dock **goes somewhere else**.
- They show on the **radar** within **1.5 screens** of you (a fog of war); further out they drop off the radar but are still tracked, so they turn up where they should.
- Build notes, PROPOSED: they're **fully simulated everywhere**, like the rocks already are; it's cheap (collisions already use a grid). Ships far from you decide what to do less often.

**Modes**
- **Docked:** **full docking**, like yours, at the station's only port. **A ship in the port blocks it**, you included: an annoyance, but it happens. **Coming in, a ship only blocks the port once its lights would be green [DECIDED, from you, 2026-12-11]:** inside the shield and slow enough to dock, as for you (before, any ship on its way in through the shield blocked it). It stays **10–30 s** (random), then has to **undock and clear the station** before it chooses its next mode:
  - mine nearby,
  - travel to another station,
  - or travel to a spot in the world and start mining there.
- **Travel:** fly to a destination (a station, or a place to mine). Arriving at a station, it docks. Arriving at a mining spot, it mines.
- **Mining:** target nearby rocks and destroy them, and **collect the fragments**. After a while (a chance, all the time, growing the longer it's been there) it moves on: to a station, or to another place to mine.
  - **Better at collecting fragments [from you, 2026-12-11: "not great at collecting the fragments"]:** build notes (PROPOSED): it flies to meet a fragment allowing for its drift, and picks it up as near as you do; it holds fire while a fragment is in its line of fire (it was shooting them to bits); it doesn't move on while there are fragments within reach; and travelling or looking for somewhere to mine, it fetches one within **500 wu** (dev panel). In a test (a mining pilot, three 90 s runs) it picked up 33 of the 35 fragments that dropped near it and shot 1; before, 15 of 21, shooting 4.
- **Defensive:** keep **rocks between itself and the threat**.
- **Escape:** leave the area until it's **far enough** from the threat. Then: if its **shield is damaged**, a growing chance it goes to a **station**; otherwise it goes **back to what it was doing**.
- **Aggressive:** attack the player or another ship, in one of two styles:
  - **Tentative:** keep its distance and strafe to get shots off.
  - **Fast attack:** fly in quickly, get shots off, fly past, come round, attack again.
  - The style isn't fixed per ship: things about the ship (below) **change the chances** of each.
  - **Following:** it follows its target. If the target is clearly **moving away and not attacking** for a while, there's a **growing chance it gives up**.

**Reflexes (in every mode)**
- **Hit by a rock:** usually **turn and destroy it**. If there are **lots of other rocks** around, **move out of the way** instead.
- PROPOSED: avoiding rocks, black holes, station shields and other ships all the time, whatever the mode. Without it they'll fly into things and look stupid; this is the hardest part to build.

**Being hit: fight or flee**
- **Nobody fights unless attacked.** A ship only goes into flight or fight if it's **attacked by another ship**: you, or (a small chance) another ship. Pirates and aliens will change that later: they attack on sight.
- **It doesn't take a hit [DECIDED 2026-12-08]:** **shots flying past** a ship can also make it change mode (a chance, as for a hit; PROPOSED: a smaller one).
- **Accidents happen:** each hit has a **chance** of a response (retaliate, or flee), depending partly on **what it's doing**. A miner that's hit is **less likely to retaliate straight away**, but may go **defensive**. **Each further hit raises the chance** of a response (fleeing or attacking). So a stray shot is forgiven, but they don't hang around when there's danger.
- **What decides fight or flee, and the attack style:**
  - its **ship compared with yours** (a Dart against a heavy ship is more likely to retreat),
  - its **loadout** (no weapons: always flee),
  - its **condition** (more likely to flee as its shield and hull go),
  - and the **pilot's temperament** (brave or timid), so two identical ships can act differently.
- Ships fighting each other use the same rules as with you.

**Stage 1 in the build (2026-12-08): ships that travel and dock.** Build notes (PROPOSED, placeholders on the dev panel, "Other pilots"):
- **20 ships**, a third starting docked; a lost ship is replaced, to keep the number steady [DECIDED, from you, 2026-12-10: "a short time after", "some way off screen"]: PROPOSED **5–12 s** later, flying in **at least 2 screens from you** (it used to be 20–60 s, undocking, sometimes in plain view). **Nothing appears in sight [DECIDED, from you, 2026-12-10]:** ships start docked only at stations **out of sight** (more than 1.6 screens beyond the station's edge, PROPOSED); with no such port free, they start flying instead. Hulls by 1 / price (Standard about 44%, Dart 30%, Corvette 15%, Gunship 7%, Hulk 4%); hardpoint 1 always has a weapon (by 1 / price), the others a 60% chance of something.
- **White, always [DECIDED, from you, 2026-12-13: a standing rule]:** other ships are **always drawn in white**: police, posses, pirates, everyone (it was silver, with police blue). Sides and roles show only in **marks** round or on a ship (battle brackets, bounty and posse tags, police lights), never in the ship's own colour. (Your ship is cyan.) On the radar, an arrowhead pointing the way it faces, within 1.5 screen widths of you (inside the radar's 3,000 wu).
- **Flying:** cruising at **240 wu/s** (each pilot 0.8–1.2 of it; you top out at 900). It works out the velocity it wants (towards where it's going, braking in time with a margin) and steers for it: a big change, it turns its nose and burns; small corrections on the reverse and side jets. **Steering round things:** a few times a second it tries a fan of velocities round the one it wants (up to 100° off, at full to a sixth of the speed, or stopping) and takes the one that stays clear longest for the least change, looking further ahead the faster it goes (up to 2.5 s). Clear of rocks, ships and cargo (by 60 wu), station shields, and black holes and anomalies (by 1,800 wu).
- **Docking:** it flies to a point outside the shield in front of a port (the nearest free one as it comes in), in through the shield slowly, lines up nose to the port, and the station takes it in as it does you. It stays **10–30 s**, then undocks backwards (waiting if something's right in front of the port) and goes to another station. **A port is taken** by a ship docked, being docked, lining up on it, or just leaving, or by any ship at its mouth: you get **PORT BUSY**, and the station won't take you. A ship that finds its port taken goes round to another free one, or waits off to one side. Lining up for over 45 s, it gives up and waits (so a stuck ship can't hold the port).
- **Damage** as yours (shield, then hull, a part lost on a new hit with the shield out, the hit cooldown; it bounces off a shield if too fast); not the engine-grinding scrape. A cannon shot does **35** to a ship per 1 it does to a rock (raised from 10 to 15 on 2026-12-08: "turn up the weapons a little in ship-to-ship combat"; then to 35 on 2026-12-09: "combat should be more brutal"; 35 is PROPOSED). That's about 3–6 cannon hits to destroy a ship (yours too). Missile blasts and the shockwave jolt and damage them as they do you. Black holes pull and crush them, rifts jump them. Destroyed: a smaller version of your ship's explosion, nothing left behind.
- **Reputation:** any damage you do costs general reputation, **100 for a whole ship** (shield plus hull) in proportion. "You" includes anything you set moving in the last **3 s**: a rock or fragment you shot, shoved or hit, and the pieces it broke into.
- In the highlights reel: a dogfight shot and traffic in three shots (see HIGHLIGHTS-REEL.md).

**Stages 2 and 3 in the build (2026-12-08): mining, and trouble.** Build notes (PROPOSED, placeholders on the dev panel):
- **What next**, after undocking (only ships with a cannon or rapid cannon mine): **30%** mine nearby, **25%** go 2,000–5,000 wu out (away from the stations) and mine there, the rest travel to another station.
- **Mining:** fetches any fragment within 900 wu by flying through it (they're theirs: no creds, and it counts as one escaping you for My Precious); otherwise shoots the nearest rock within 1,400 wu (not right by a station), holding 250 wu off it, nose on it (leading it), firing when within 5°. A cannon shot every 0.45 s (about), the rapid cannon at its rate; unlimited ammo. It moves on at random, about once a minute and more likely the longer it's been (60% to a station, 40% to mine elsewhere), or when there are no rocks left near. Rocks they destroy give you nothing.
- **Rock-hit reflex:** hit by a rock, it holds still and shoots it (up to 6 s), unless more than 4 rocks are within 700 wu.
- **Their shots** hit rocks, fragments, other ships and you (15 damage per cannon shot, as yours do to them).
- **Trouble:** a hit (or bump) adds 1 to its **alarm**, a shot passing within 120 wu of it **0.35**; the alarm fades over 30 s. Each time, the chance it **responds** is 1 − e^(−0.5 × alarm) (so about 40% on a first hit, 63% on a second): **× 0.4 while mining**, when instead it may go **defensive** (half the time); **× 0.25** when it was another ship. Responding: **fight or flee**, by a roll weighted by its **mass against theirs**, its **condition**, and its **nerve** (0–1 per pilot); no working gun, it always flees.
- **Sat still [DECIDED 2026-12-08]:** a pilot that isn't docked but is **stationary for more than 3 s**, and isn't firing, changes mode. Build notes (PROPOSED): still is under 5 wu/s; not firing is no shot in the last 1.5 s; a ship waiting for a busy port is left alone (waiting is allowed); otherwise it drops what it was doing (trouble included) and travels to another station. In a 5-minute test it happened once.
- **Reflexes [DECIDED 2026-12-08: "some kind of delay for reflexes", not an instant response]:** once it's decided to do something about being hit or shot at (fight or flee, or take cover), it does it after **0.4–0.9 s** (PROPOSED). Further hits meanwhile can still raise it from taking cover to fighting or fleeing, but don't put it off. If it's docking or docked when the moment comes, and it's over 2 s late, it lets it go.
- **Attack:** the style is rolled each run: light ships and bold pilots more often **fast** (run in at 1.6 × cruise, firing; past; out 1.5–2.5 s; round again; 30% chance to re-roll the style); otherwise **tentative** (hold 550 wu off, strafing at 110 wu/s, switching side every 2.5–5 s, nose on the target). It gives up beyond 4,000 wu, or (once the target is getting away and hasn't attacked it for 3 s) with a chance growing each second; badly hurt (under 30%), a timid pilot may break off and run. Then back to what it was doing.
- **Escape:** away at 1.6 × cruise until 2,500 wu off and left alone 3 s; then a chance (the share of shield it's lost) of going to the nearest station, otherwise back to what it was doing.
- **Defensive:** behind the nearest medium or large rock (from the threat), facing the threat; left alone 8 s, it goes back to work.
- **Red ring:** two pulsing red rings round a ship attacking **you** (not one attacking another ship).
- **Your homing lock** picks other ships as well as rocks (and a missile whose target is gone retargets on either).
- **Crevices:** pressed against a station's structure for 1.5 s, it's pushed straight out from the station's centre. **Crowding:** checked each second; 3 others within 400 wu, and one ship (travelling, waiting or mining; not one docking or in trouble) heads for another station (not again for 20 s).
- **Damage bars:** under the ship, shield (blue) over hull (cyan), each about the ship's width.
- Not yet: their missiles, homing missiles and shockwave (only the cannon and rapid cannon are used; a ship with neither doesn't mine and always flees), your tractor beam on them, the engine-grinding scrape. Pirates and aliens (who attack on sight) come later.
- **Stray pirates [DECIDED, from you, 2026-12-14: "rarely - only 1 every few minutes"; timing from you, 2026-12-14: every 1:30–3:30, at most 2 at once]:** besides job pirates, a lone pirate sometimes turns up on its own: one every **1½–3½ minutes** (random), **at most 2** about at once; it appears out of sight (at least 2 screens from you), well away from stations (more than 1,500 wu outside a shield) and clear of rocks, in a random hull. It prowls round a spot and **moves on to a new spot** 2,500–6,000 wu away every 60–120 s. It's an ordinary pirate otherwise: no tag, no bounty and no radar colour (white, like any ship not in a battle; red is only for pirates you're hired for), and it attacks bystanders (and you) on sight; it isn't held back like a job pirate. None while the start menu shows, and none in the highlights reel. Tuning: `pilots.strayMin/strayMax/strayCap/roamMin/roamMax` (dev panel, Other pilots). Numbers PROPOSED: where it appears and how it roams. Headless test (timer shortened to seconds): 2 strays, never more at once, each moved spot 8–9 times, and they attacked a bystander.
- **Rock clusters draw miners [DECIDED, from you, 2026-12-14: dense rocks attract miners, to even the field out again]:** a ship off to mine somewhere picks a **cluster** 60% of the time (PROPOSED), if there is one; otherwise a random spot as before. A cluster (PROPOSED): the field counted in 2,000 wu cells, each with its 8 neighbours; a 6,000 wu block holding 2× the average or more, away from the stations. Picked at random, likelier the denser it is and less likely the more miners are already there or on their way (so they spread over several). It heads for the middle of the rocks there. Tuning: `pilots.clusterCell/clusterDense/clusterPull`. Headless test: a heap of 120 small rocks drew 109 of 170 prospecting trips; once it was gone, 1 of 17.
- **Trapped among rocks [DECIDED, from you, 2026-12-14: a trapped ship switches to mining to escape; police mine too, but don't collect the fragments]:** a ship travelling (outside a shield), prospecting, on patrol or prowling that has hardly moved (less than 300 wu in 6 s) with 4 or more rocks within 250 wu of its hull is trapped (numbers PROPOSED). It **shoots its way out**: the nearest rock (even near a station, unlike ordinary mining), until no rock is within 400 wu or 40 s have passed, then goes back to what it was doing. Miners pick up fragments within 400 wu meanwhile; **police never collect fragments** (and don't detour for them). Only ships with a working gun. Tuning: `pilots.trapCheck/trapMove/trapRocks/trapNear/clearReach/clearMax`. Headless tests: a boxed-in bystander and police ship each cleared their way out and carried on; in a 5-minute natural run, 11 clearing spells (3 police, 8 bystanders, 5–40 s each), no ships lost.
- In a 5-minute headless run: 49 dockings, 11 spells of mining, 17 fragments collected by them, 2 ships lost. Shooting at a ship (8 tries): 6 attacked (both styles), 2 fled.
- In a 6-minute headless run: about 45 dockings, no ships lost.

**Decided 2026-12-08**
- **How many ships, and the reputation they appear at:** OPEN, to be decided by trying it with ships in the game.
- **What counts as a hit:** **anything of yours** that touches them: shots, missiles and their blasts, a rock you shoved into them, a bump from your ship.
- **Your homing lock picks other ships** too (so it can start a fight by accident).
- **Reputation:** **every hit costs reputation, in proportion to the damage done** (shield and hull); destroying a ship adds up to a **significant** amount. PROPOSED: general reputation; a whole ship's worth (shield plus hull, from full to destroyed) is 100, twice what the best job gives (jobs give 5–50).
- **The red threat marker** is for a ship **attacking you** (for now).
- **The port:** while a ship is in it, the station won't take you: **"PORT BUSY"** until it's left. A ship that finds you in the port **waits nearby**.
- **Their fragments:** they **just collect them** (no selling).

**Roles and sides [DECIDED 2026-12-09]**
- **A role** is who a pilot is, fixed for the ship: **bystander** (the miners and couriers), **police**, **pirate**, **invader** (the incursion missions, later). It's **separate from temperament**: you can have a brave bystander or a timid pirate.
- **A battle** is **any ship-to-ship combat**. Each ship in it is on a **side**: the **aggressor's**, the **defender's**, or (police who think everyone's in the wrong) **one of their own against both**. There can be **any number of sides**.
- **You** are the aggressor if **you start the fight**, the defender if you're attacked and **react**.
- **Joining:** a pilot **near a battle** can decide to **team up with one side or the other**, and its **role decides which**: **peaceful pilots** (bystanders) are **more likely to side with the defender**; **pirates and invaders** join the **aggressor**; **police** go **usually after the aggressor**, sometimes **both sides** ("everyone's in the wrong", for instance you and a bystander). **How near** depends on **temperament**: **timid** pilots only **within a screen**, **brave** ones from **further afield, but not more than a screen away**.
- **It ends** when the sides have **fled or are dead**: once everything's **calmed down**. **Brave pilots are less likely to back down.** Pilots **forget** a battle once it's over (for now).
- **Police never turn on each other [DECIDED 2026-12-09]:** a police ship never targets another police ship. **Damage is universal**: a police shot that hits another police ship damages it like any other, but it **doesn't make it turn on them** (no fight or flee). Build notes: they never start a battle with each other, and are always all on one side of a battle.
- **Police stand together [DECIDED 2026-12-09]:** once a police ship is in a fight, it **won't leave it while any other police are in it**. Build notes: it always fights rather than flees (unless its gun's gone), doesn't break off when badly hurt, turns back if it was fleeing when others arrive, and doesn't give up on a target (moving on to another, or staying on that one). Once it's the only police ship left in the fight, the usual rules apply.
- **Police decide together [DECIDED 2026-12-09]:** once **one police ship has decided** (which side, or against everyone), **all the police follow that decision**.
- **Police warn first [DECIDED, from you, 2026-12-17; numbers PROPOSED]:** police joining a fight they're not part of **give a warning before opening fire**, with **short siren bursts** (then the siren's on as before). A **bystander attacking** stands a chance of **backing down** (out of the fight; whoever it was fighting lets it be). A **pirate** stands a chance of **fleeing**, and then **the police chase it** (they don't give up on it). Build notes (PROPOSED): the warning lasts **3 s** (`policeWarn`), the police hold fire through it unless they're fired on; **1 s** in (`warnReact`), a bystander backs down with **60%** (`policeBackDown`), a pirate flees with **40%** (`policeFlee`). If you're the one they're against: "POLICE: CEASE FIRE" on the screen. Police that are attacked themselves respond at once (no warning).
- **Police [DECIDED]:** in the game, **one per station**, guarding it. **Lights**: proper lights, with **a good bit of bloom** in a battle, flashing **blue and red**; on patrol, steady **blue** and **less bloomy** [DECIDED 2026-12-09]. They're **obviously police when passive too** [DECIDED 2026-12-09].
- **Ganging up [DECIDED 2026-12-09]:** **pirates and police** tend to **gang up on a single ship** as much as possible. **Bystanders are more erratic.**
- **Brutal combat [DECIDED 2026-12-09]:** weapons have **more effect on ships**: ships were surviving too long.
- **After a fight [DECIDED 2026-12-09]:** coming out of combat, a ship **pauses** (a moment's contemplation) before going about its business, and is then **more likely to make for the nearest station**.
- **Fleeing [DECIDED 2026-12-09]:** a fleeing ship makes **evasive manoeuvres**, **weaving erratically**, rather than turning and running in a straight line.
- **Team colours [DECIDED 2026-12-09]:** ships in a battle are drawn in their **side's colour**: **red for aggressors**, **green for friendlies** (the defender's side; purple at first), **blue for police**. Build notes: out of a battle, other ships stay silver, and **police are always blue** (that's what makes them obviously police when passive); police on a side of their own (against everyone) are blue too. The radar arrows take the same colours. **[Superseded: sides shown by corner brackets (2026-12-10); and ships are always white (2026-12-13), police included: their lights show they're police. On the radar police are still blue arrowheads.]** The lights are a **bar of two** across the middle of the ship with a wide soft glow: on patrol both blue, breathing gently; in a battle, **blue one side and red the other**, swapping, in quick double flashes.
- **Side marks and damage [DECIDED, from you, 2026-12-10]:** the ship itself is no longer recoloured.
  - In a battle, a ship's side shows as **corner brackets** round it, in the side's colour (red, purple or blue as above).
  - Other ships' damage shows as **pips** under them: five for shield and five for hull. The hull pips go green, then amber, then red as it's hurt.
  - Build notes (PROPOSED): the pips show on every ship in a battle (since 2026-12-10; see "When the damage shows"). Marks and pips are drawn over the glow, so they stay crisp. Police hulls stay blue.
  - **The defender's side is green**, not purple (from you, 2026-12-10).
  - **Homing lock [DECIDED, from you, 2026-12-10]:** four chevrons round the locked target, moving slightly inwards, then resetting back out and going again. It replaces the corner box, which clashed with the side brackets. Build note (PROPOSED): each cycle takes about 0.8 s, and the chevrons fade in at the outside so the reset doesn't jump.
  - **Removed (from you, 2026-12-10):** the pulsing red ring round a ship attacking you. The red and green side marks replace it.
- **Police never go for an innocent bystander [from you, 2026-12-10: "the police attacked the innocent bystander...?"]:** two fixes.
  - **Strays:** a shot from a pilot going for another ship, hitting a ship that isn't in a battle against it, is a stray. It can make the ship evade, but it doesn't put the ship into the battle (on the wrong side), and it doesn't make it fight. A bystander whose shield a stray takes out just flees. Your own shots always count.
  - **The police's side:** with pirates (or invaders) in a battle, the police always take the side against them. The "everyone's in the wrong" side of their own (25%, PROPOSED) is only for battles without pirates: between bystanders, or you and a bystander.
- **Side marks only once a ship has fired [DECIDED, from you, 2026-12-10]:** a ship's side shows only once it has actually fired on someone in the battle, even if it was already on a side. Build note: police lights still flash for the whole battle.
- **Bystanders without shields flee [DECIDED, from you, 2026-12-10]:** a bystander whose shield has just gone has a high chance of fleeing. Build note (PROPOSED): the chance is 80%.
- **Ship explosions [DECIDED, from you, 2026-12-10]:** bigger, with bits of the ship and a visual 'whoomp', scaled by hull size. Build notes (PROPOSED):
  - Size goes with the cube root of the hull's mass: a Dart is about 0.8× a Standard, a Hulk about 1.7×.
  - The whoomp is a hot flash, then a shock ring racing out to 5× the ship's radius × size and thinning as it fades.
  - The ship bits are pieces of its own outline, in its colour, hot at first, tumbling away; burning chunks and sparks go with them.
- **How good a shot [DECIDED, from you, 2026-12-11]:** every pilot has its own accuracy, set when the ship is made. From least to most accurate on average: **bystanders, pirates, police**, with overlap (a small chance a bystander is a better shot than a police pilot). Build notes (PROPOSED, dev panel): accuracy 0..1 is the role's average (bystanders 0.3, pirates 0.55, police 0.75) plus a bell-curve draw × 0.15; each shot is off by a random angle, typically 8° at accuracy 0 down to 0.5° at 1 (about 5.7° for a typical bystander, 3.9° a pirate, 2.4° a police pilot). A bystander beats a police pilot about 1.7% of the time, a pirate 12%.
- **Police strength [DECIDED, from you, 2026-12-10]:** police shields are **50% stronger**. Police always have **at least the rapid-fire cannon**, which in practice means the rapid-fire cannon. A police ship that isn't actively firing at someone or evading goes after a pirate that's attacking a colleague. They still gang up: of the pirates attacking colleagues, one already being attacked by other police counts as much nearer. Build note (PROPOSED): "not actively firing" means it hasn't fired for 1 s. A formation follower takes its leader's target instead.
- **Pirates [DECIDED]:** the role exists, but **none are in the game yet** (only for testing).
- **Evading [DECIDED, from you, 2026-12-09]:** a ship fired on (a hit or a near miss) by more than one ship within 2 s evades at once. This is not a full flee. It jinks across the line of fire, this way and that, keeping its nose on the ship it's after and firing back (PROPOSED). Or it ducks behind a rock, keeping the rock between itself and the shooter, if one is feasibly close. Build notes (PROPOSED):
  - It gets back to the fight after 1.5 s without fire from more than one ship.
  - It takes cover with a 50% chance, using a rock that isn't small, within 900 wu, and on the far side from the shooter.
  - It leaves cover if the shooter comes within 350 wu.
- **Fleeing** can also use rock cover, with the same chance and rules (PROPOSED). It stays in cover until it has been left alone for 4 s.
- **Build notes (PROPOSED, 2026-12-10), from the combat trials:**
  - Police on patrol whose side is in a battle (a ship has gone for one of them) go straight in, rather than waiting to be hit.
  - A ship still attacking after its battle has broken up around it starts a battle again. The aggressor is whoever hit first, as ever.
  - Pirates' nerve: pirates are in it for themselves. Below half their shield + hull, each second there's a 50% chance (× 1.5 − temperament) that a pirate breaks off and runs. When its side loses a ship, each pirate on it has a 35% chance (× 1.5 − temperament) of running.
- **Police formations [DECIDED, from you, 2026-12-09]:** two or more police close together and not under fire form up, either side by side in a line, or in a V pointing either way. The formation isn't locked: they try to keep it on patrol and when attacking. A follower in an attack fires at its leader's target. Build notes (PROPOSED):
  - "Close" is within 900 wu. "Not under fire" means not fired on for 3 s.
  - The ship that has been about longest leads. The shape is picked at random when the formation forms.
  - Spacing is 170 wu.
  - A ship drops out if it's 1600 wu from its leader, or stops patrolling or attacking (flees or evades, for example).
- Build notes (PROPOSED, placeholders on the dev panel, "Other pilots"):
  - **Who's the aggressor:** a battle starts when a pilot responds to being hit or shot at (fights or flees), or a pirate attacks; whichever ship **hit the other first** in the last **15 s** is the aggressor (otherwise the attacker). You join a battle by **hitting a ship in it** (on the other side from it), and leave it once you've **docked**, or left it alone for **8 s** with nobody attacking you. A ship hitting someone **on its own side** is forgiven.
  - **Joining:** each pilot **decides once** per battle, when a ship in it comes within **0.5 screens (timid) to 1 screen (brave)** (screen widths, by temperament). Only pilots with a working gun, going about their business (not docked, docking or already in trouble). **Bystanders:** **0.3 × (0.5 + bravery)** chance to join (0.15–0.45), **80%** of them for the **defender**. **Police:** always join; **25%** of the time against **everyone** (a side of their own), otherwise with the **defender**; that's decided **once per battle** by the first police ship in it, and the rest take the same side. **Pirates and invaders:** always, with the **aggressor**. A pilot that joins attacks the **nearest enemy**, and moves on to the next nearest when that one's gone.
  - **Leaving:** a ship leaves its battle when it's destroyed or docked, or has gone back to what it was doing (not attacking, fleeing or about to react) with nobody attacking it. A battle with **one side left** is over.
  - **Ganging up:** every **1.5 s** police and pirates in a battle look again at who to go for, counting each of their own (same role, same side) already on a ship as **1,500 wu nearer**, so they converge on one. Given up on a target, they move on to another in the battle rather than leaving it. **Erratic bystanders:** they pick at random among the nearer enemies, and at random times (every 1.5–5 s) have a **50%** chance of switching to another (with a fresh way of attacking).
  - **The pause:** **1.5–3.5 s**, easing off to a slow drift (it isn't counted as sitting still); a ship attacked meanwhile reacts as usual. Then: police back to their patrol; others to the **nearest station** with a **60%** chance (or more: at least the share of their shield that's gone), otherwise back to what they were doing. (Escaping far enough also ends in the pause.)
  - **Weaving:** fleeing, it jinks every **0.35–1.1 s** to a random angle of up to **55°** either side of straight away (70% of the time to the other side from the last).
  - **Deliberate attacks:** the smaller response chance between ships (a stray shot let go) doesn't apply when the shooter is deliberately attacking it.
  - **Backing down:** the chance an attacker gives up on a target that's getting away is scaled by **1.5 − bravery** (brave ones hang on).
  - **Police:** one per station, **patrolling round it 600 wu outside the shield** at half cruise speed; armed with a cannon or rapid cannon on hardpoint 1; any hull. Shot at, they **always respond** (fight or flee, by temperament as usual), never shrugging it off as the others may. Lost, one is **replaced** 5–12 s later (PROPOSED), arriving on its patrol ring at a point **out of sight** (or, if all of it is in sight, 2 screens from you, out from the station); after a fight (or docking somewhere) they go back to patrolling their own station. The light: a small round light at the ship's middle.
  - **Hunting stragglers [DECIDED, from you, 2026-12-10]:** pirates tend to go after **ships that have split off from their group**, unless they're **under direct fire**. Build notes (PROPOSED, dev panel): a ship is a straggler by its distance to the nearest ship on its own side in the battle: not at all within **450 wu**, fully at **1,400 wu** (a ship with no allies there isn't one). A pirate counts a full straggler as **1,800 wu nearer** when choosing its target, and won't give up chasing one that's running (more than half a straggler). "Under fire": shot at in the last **1.5 s** by a ship still alive; then it goes for the nearest, as before.
  - **Pirates (testing only: "Pirates" on the dev panel, at the start of a new game):** they go about like other ships, but now and then look for **someone to attack within a screen** (not inside a station's shield): the nearest ship that isn't a pirate, **the police only if there's nobody else**, you included.

**Still OPEN**
- All the chances and timings (dev panel placeholders).
- PROPOSED build order: (1) **ships that travel and dock**: flying, avoidance, radar, docking, the port rule; (2) **mining** and the rock reflex; (3) **being hit**: defensive, escape, aggressive, following, the threat marker.

## 8. Missions

| Mission type | Objective | Pressure |
|---|---|---|
| **Clear Field** | Destroy all asteroids in the sector (the classic) | Splitting rocks multiply, collisions |
| **Debris Clean-up** | Clear junk orbiting a planet without hitting the satellites mixed in | Gravity, precise shooting, protected objects |
| **Escort / Defend** | Keep a satellite or station alive while threats close in | Enemies, stray rocks |
| **Capture & Deliver** | Grapple an object and tow it to a station on a solid bar (in the build: §8.3) | Towed mass swings your ship around; knocks; volatility |
| **Survival** **[LATER]** | Last as long as possible against escalating waves | Pure arcade |

### 8.1 Capture & Grapple **[DECIDED — in the build, see §8.3]**

- The **tractor beam** reels the object in and it locks on to the **grapple**: a **solid bar** (not a rope or spring). The towed object has mass, swings with momentum and pulls on the ship, as in Thrust.
- Heavy cargo changes the handling a lot; the board warns when a job is heavy for your ship.
- **Towed cargo can be damaged** by knocks. You can **release** it (R), and it drifts on as it was moving, so it can be flung.

### 8.2 Mission Ideas **[IDEA — from the user, 2026-12-04]**

- **Clear asteroids below a level:** thin the field out until it is below a given level.
- **Repair a station:** dock with the station and wait while the repair happens.
- **Deliver a package:** the package hangs off your ship while you carry it. **In the build** (§8.3): small packages in the hold, heavy ones on the grapple.
  - **Dangerous packages:** pull more than a certain g and the package goes **volatile**. If it stays volatile, it **explodes**. **In the build** as volatile cargo (§8.3): strain builds above the g limit, recovers below it, and the explosion damages the ship.
- **Fend off pirates.**
- **Fend off an invasion.**
- **Destroy a large frigate.**
- **Point-to-point race / urgent delivery.**
- **Lap races.**
- **Scan something:** a space anomaly, a planet or a moon.
  - You need to **point at it, while stationary, and scan for a set number of seconds**.
  - Anomaly types so far (more to come):
    - **Black hole:** high gravity.
    - **Anti-gravity thing:** negative gravity.
    - **Space rift:** lightning comes out of it and teleports you small distances.

Open questions for these are Q-M5 to Q-M8.

### 8.3 Delivery & Capture Jobs **[DECIDED: in the build; numbers are placeholders]**

- **Job types so far [DECIDED]:**
  - **Deliver a small package to station X.**
  - **Deliver a small package to station X within Y time.** A counter runs down.
  - **Deliver a heavy package** (optionally timed).
  - **Capture an object and deliver it:** a **satellite**, a **stranded ship**, a **rare element**, an **astronaut** or a **comet**, each with a **different weight**.
  - **Spin and drift [DECIDED]:** the objects to capture (and a strange artifact left to recover) have a **small amount of spin and drift**. Build notes: each drifts at 6–18 wu/s and turns at 0.1–0.45 rad/s, picked at random (dev panel "Cargo & grapple", with the comet's speed).
  - **Comet [DECIDED]:** a thing to capture that **moves in a straight line, with no spin**, and has **comet effects**: a **harder, higher-value job**. Build notes: it flies at 150 wu/s, nose along its path (a knock changes its course but never sets it turning); weight 8; pay ×2.5. Drawn as a lumpy icy nucleus in a soft blue-white coma, with a straight, narrow blue ion tail and a broader gold dust tail curving off to one side, motes of dust glinting as they drift back along it; the tails swing round smoothly as its path changes. Kept soft (turned down slightly after the first look) [DECIDED], with **particles coming off the tail** [DECIDED]: shed along it, they fall behind and drift out to the side, fading over 1–2.4 s. Out of time: "OR IT IS GONE", COMET GONE (wording PROPOSED). One of the five capture kinds at random, so 1 in 5 captures.
- **Heavy packages [DECIDED]:** towed on the grapple. You **leave the station with it already grappled**; no tractor beam needed.
- **Capturing [DECIDED]:** you need a **tractor beam** to grapple the object. **No tractor beam, you can't sign up** for the job.
  - **Timed captures [DECIDED]:** some are timed. If time runs out before you grapple it, the thing **disintegrates / is destroyed / explodes**. **Once it's grappled it will no longer explode** on the timer.
  - **Say what happened [DECIDED]:** when one runs out, the expanding text says what became of it, e.g. **ASTRONAUT DEAD**.
  - **Grappling [DECIDED]:** hold the tractor beam on it; once it's reeled in close it **locks on**. A key **releases** it (build note: **R**).
  - **Delivering [DECIDED]:** **dock with it still attached**.
- **The grapple [DECIDED]:** a **solid bar** between the ship and the item grabbed. The item has **mass**, and the ship and the item **affect each other** (think of the classic game Thrust).
- **Damage [DECIDED]:** if a towed thing **hits something, it takes damage**. **Only towed things** take knocks; a small package in the hold doesn't.
- **Volatile [DECIDED]:** both packages and things being rescued can be **volatile**.
  - Knocked to zero, a volatile thing **explodes, damaging the ship too**.
  - **G-force limit:** accelerate it too much and it may **go critical and explode**. The limit is a **combination of time and g-force**: the higher the g-force, the faster it builds, so a **low g-force over time** can make it explode, and so can a **short burst of high g-force**. **Below the limit it recovers.**
  - The **intensity of the volatility is animated** as it rises, before it explodes.
- **Built from parts [DECIDED]:** a job is a base idea (deliver) with small pieces added to it, so more can be added later: **package size** (small now; **large** later), **volatility**, **time bound**, **multiple stops**, and whatever else comes up.
- **Running out of time [DECIDED]:** the board can generate any of three outcomes, and **the more risk for the player, the higher the pay** when it succeeds:
  - **late pays less:** you can still deliver, for reduced pay;
  - **fails:** the job ends and the package is lost;
  - **fails + fine:** the job ends, the package is lost, and you pay a fine. You can't take one of these jobs unless you have enough creds to pay its fine; the board shows it greyed out with the amount needed.
- **Small packages [DECIDED]:** no effect on the ship (for now).
- Build notes for cargo, grapple and volatility (placeholders; dev panel "Missions" and "Cargo & grapple"):
  - Weights (the starter ship is 7): heavy package 8, satellite 6, stranded ship 12, rare element 3, astronaut 2. Toughness: 60, 40, 80, 30, 20.
  - What happens when a timed capture runs out: the satellite is destroyed, the stranded ship **explodes**, the rare element disintegrates, the astronaut dies ("OR THEY DIE" on the board). When it happens: SATELLITE DESTROYED, STRANDED SHIP EXPLODED, RARE ELEMENT DISINTEGRATED, ASTRONAUT DEAD in expanding text, and "OUT OF TIME: ... : JOB FAILED" on the HUD. A volatile one explodes whatever it is. Once grappled, the job has no time limit left.
  - Each has its own green vector outline (green: protected, §3.1): a braced crate, a satellite with panels and a dish, a blunt little freighter, a crystal in a ring, a figure in a suit.
  - The bar runs from the ship's centre to the cargo's centre, at ship radius + cargo radius + 30 wu. It neither stretches nor compresses, and the pull and push along it are shared by mass. It's attached at the ship's centre, so towing doesn't twist the ship; the cargo spins freely. The ship and its own towed cargo never collide. Drawn as a double rail with a joint at each end.
  - The tractor locks an object on once it's within 40 wu of the bar's length. One thing on the grapple at a time. Let go (R), it drifts on; with a tractor fitted you can grab it again.
  - Docking with cargo on: while the station brings you in and while you're docked, the cargo follows on the bar without colliding, held straight out from the port. Docking at the destination with the job's cargo on the grapple delivers it; without it, you're told to bring it.
  - Knocks: damage = (change in the cargo's speed − 25 wu/s) × 0.3. Missile and volatile explosions also knock cargo. Bullets pass through cargo.
  - Volatility: smoothed acceleration (over about 0.1 s) against a limit of 150 wu/s². Above it, strain builds at 0.15 × (fraction over the limit)² per second; below it, strain falls by 0.2 per second; at full strain it explodes (radius 180, the same kind of blast as a missile, shoving and damaging rocks, cargo and the ship). For the hold, the ship's own acceleration counts. Examples: a starter ship at full thrust with a volatile small package goes critical in about 7 s, and recovers fully within a few seconds of easing off. Towing a heavy volatile package, the starter ship can't reach the limit on thrust alone, but swinging it round hard does. A hard knock or a bounce off a shield is a short, high burst and adds a lot of strain at once.
  - **No circle round volatile things [DECIDED]:** it looked like a shield. Build notes: nothing shows while it's calm. As strain builds, the thing's own outline glows and throbs, faster and brighter, amber to red to flashing white; past about a third, sparks crackle out of it, and it shakes near the end. With a small package in the hold, the sparks come off the ship. The HUD shows the cargo's condition and a VOLATILE strain meter.
- **Weight on the job [DECIDED]:** a grapple job shows **how heavy** its cargo is, with a **warning if it will significantly affect your ship**. Build notes: "WEIGHT 8 (YOUR SHIP 7)"; if towing it would leave your current ship under 67% of its acceleration, the job is in red with "!! HEAVY FOR YOUR SHIP, 47% ACCELERATION" (dev panel "Heavy warning below accel share").
- **Expanding text for job events [DECIDED]:** e.g. **grapple attached**. Build notes: job messages (grapple attached, delivered, out of time, failed, abandoned) grow across the screen like the loss alerts, gold for good news and red for bad; plus GRAPPLE RELEASED and "HEAVY PACKAGE ON THE GRAPPLE" on leaving a station (cyan), a red "CARGO HIT: 45%" when towed cargo takes a real knock, and "VOLATILE: EASE OFF" once as strain passes 60% (again only after it's cooled right off). Several at once stack, each keeping its own line until it's gone (so the others don't jump when an earlier one ends); the lines spread as they grow but only to about a tenth of the screen apart, so a burst of part losses all stays on screen. Overlapping and competing with each other in a busy moment is intended: it should feel overwhelming. Not while docked: the station menu shows the messages instead. The HUD job line and the station menu list every recent job message (up to 4), not just the last.
  - The board: 35% small packages, 30% heavy packages, 35% captures (one of the four at random). 30% are volatile (pay ×1.5); about half are timed. Pay = (30 + 10 per 1000 wu of route) × (1 + weight × 0.1) × the risk factors; a capture's route runs from the station to the object to the destination. Captures sit 2,500–8,000 wu from the station, clear of shields, and can go to any station, including the one you're at. Timed heavy deliveries allow for slower flying (timed at 60% of the usual speed); a timed capture's limit covers getting to the object. **Grapple jobs get 3× that time** [DECIDED: at least 3×], heavy deliveries and captures alike.
  - HUD and markers: until the object's on the grapple, the job line shows its distance, an edge arrow points to it ("SATELLITE 4.2K · GRAPPLE"), and the radar shows a green diamond.
  - **The next thing to do [DECIDED]:** on a job with more than one step (grapple it then dock, scan it then dock), the **next** thing you have to go to is shown in **yellow (gold)**, with its edge arrow **flashing**: the cargo or scan target first, then the station. The same goes for a plain delivery's station arrow. The other markers keep their own colours (a destination that isn't next yet is pink, still marked DELIVER). The job line's distance and the radar mark follow the same rule.
- **One job at a time [DECIDED].**
- Build notes (all numbers on the dev panel under Missions):
  - Each station's Job Centre offers 6 jobs (was 4) to other stations, freshly generated each time you dock there. About half are timed, with one of the three outcomes at random.
  - Pay = (30 + 10 per 1000 wu of route) × the package's factor (small 1) × the time-limit factor: ×1.3 late pays less, ×1.6 fails, ×1.9 fails + fine. Late delivery pays 50%; the fine is 50% of the job's pay (creds don't go below 0).
  - Time allowed = route length ÷ 300 wu/s + 30 s. The counter starts when you take the job and keeps running while you're docked. It **stops at game over** [DECIDED], so nothing expires after the ship is lost.
  - Delivered automatically when you dock at the destination; the pay is added and the message shows at the station and in flight.
  - **ABANDON JOB** in the Job Centre gives the job up. A fails + fine job charges its fine if you abandon it before time runs out; other jobs cost nothing.
  - HUD: "JOB  SMALL PACKAGE → HALCYON", then the distance and countdown underneath (flashing red under 15 s, then LATE and a count up on a late-pays-less job).
  - In the code: a job has a base (deliver or capture) and a cargo from a table (`src/data/cargo.ts`). The other pieces are "traits", each one rule (how it reads on the board, its pay factor, a check before you can take it, its countdown, what happens when it runs out, what it changes on delivery): today the time limit and volatile. Stops are already a list, delivered in order; the board only makes one-stop jobs for now.

### 8.4 Scan Jobs **[DECIDED: in the build; numbers are placeholders]**

- **Scan something [DECIDED]:** go to it, **point at it and scan for a set number of seconds** (**no need to hold still** [DECIDED 2026-12-05]: as long as it's in the scanner's cone, it scans), then **dock at a station with the data** to be paid.
- **Needs a scanner [DECIDED]:** fitted in a hardpoint, bought at the Armoury. **No scanner fitted, you can't take a scan job.**
- **What there is to scan [DECIDED]:**
  - **Strange artifact:** does nothing; it just has to be scanned.
  - **Black hole:** high gravity, pulling you in.
  - **Anomaly:** the anti-gravity thing, pushing you away.
  - **Space rift:** lightning comes out of it and teleports you small distances. **It affects other things too [DECIDED]:** rocks, fragments, cargo, and fired shots and missiles, so the ship is struck less often.
- **More artifacts to come [DECIDED]**, so there's variation.
- **Timed scans [DECIDED]:** when the time runs out, **the event ends**, so there's no "late pays less": a timed scan either **fails with nothing** or **fails with a fine**. The event ending has its own **animation**, and the text says what happened to it.
- **Artifact recovery bonus [DECIDED]:** after scanning a strange artifact, **1 in 3** offer a **bonus: double pay for recovering it**.
- **Black hole radiation [DECIDED]:** when something falls into a black hole, there's a **pulse of radiation**: a pulse of energy, not particles flying out. Medium and large rocks are swallowed sooner (a bigger detection size), not only when their centre reaches the core.
- **Nearby warnings [DECIDED]:** coming near the black hole, the anomaly or the rift puts up a message: "GRAVITY WELL DETECTED" and suchlike.
- **More effects round the rift [DECIDED].**
- Build notes (placeholders; dev panel "Scan targets", Weapons → scanner, Missions):
  - Scanner: 150 creds. Scanning needs the target within 1,200 wu (to its edge) and within 10° of the nose, and FIRE held, however the ship is moving. Each scan takes 5 s. Interrupted or let go, the progress falls back at half the rate. Progress shows **next to the ship**, not on the HUD: a bar under the ship with the seconds left (SCAN 2.3s), or why it isn't scanning (OUT OF RANGE, POINT AT IT), and a **5, 4, 3, 2, 1 countdown in expanding text**, then SCAN COMPLETE; a sweeping violet fan from the emitter, and brackets on the target that close in as the scan runs.
  - Gravity (black hole in, anomaly out) [DECIDED: weaker, so you stand a chance of scanning]: stronger with the square of closeness, capped at 1,500 wu/s², out to 4,000 wu. The same for everything whatever its mass: the ship, rocks, fragments and cargo (not bullets or missiles). Set by its pull at 1,200 wu: **black hole 20 wu/s², anomaly 12 wu/s²** (were both about 75). So the black hole pulls 80 at 600 wu and 320 at 300 (more than a starter ship's forward thrust of 296); the anomaly pushes 48 at 600 wu.
  - Near the gravity ones you still fight them while you keep the nose on: the black hole pulls you towards it while you face it, so you hold off on **reverse** thrust (104 wu/s² on the starter), and against the anomaly on forward thrust. Since 2026-12-05 the ship needn't be still: you can also circle, strafe or fly past while keeping it in the cone.
  - **The black hole takes skill [DECIDED: keep it this way]:** holding reverse balances the pull at only one distance (about 526 wu on the starter), and that balance is unstable, so you **feather reverse** or keep moving. Too close and you fall in. It's possible, there's jeopardy if you get too close, and it takes skill; that's important. (Written when the scan needed the ship still: without that, it's easier. Whether it's still enough of a test is open: Q-M9.)
  - Timed scans: the clock is to **finish the scan** (time to get there, plus 30 s, plus 3× the scan time); it **stops once it's scanned**, and you take the data in at your own pace. Out of time, the event ends: it spins up and collapses to a point while a ring rushes in, then flashes out (1.4 s), "BLACK HOLE COLLAPSED" (the artifact VANISHED, the anomaly FADED, the rift CLOSED). Half of timed scans fine you (half the pay), half just fail. Board text: "SCAN WITHIN 1:06 OR IT COLLAPSES · FAILS IF LATE".
  - Artifact bonus: on scanning, the artifact stops turning and becomes something you can grapple (weight 4). "SCAN COMPLETE" then "BONUS: ×2 FOR RECOVERY". It's optional: deliver the data with it on the grapple for double pay, or without it for the normal pay. Its edge arrow reads "STRANGE ARTIFACT · BONUS". It needs a tractor beam to pick up. If it's destroyed, the bonus is lost but the job carries on.
  - The black hole's core (60 wu) crushes the ship (25 damage per hit, every damage cooldown) and swallows rocks and fragments; cargo that falls in is lost. Rocks go once their centre is inside 0.8 × the core, plus 0.6 × their own radius for medium and large rocks (so a large rock of radius about 170 goes about 150 wu out, not 48). Whatever falls in sends out a **pulse of radiation**: a soft, glowing violet-white shell that swells out of the core over 1 s, thinning and fading as it goes, while the core flares. Bigger things make a bigger pulse (out to about 680 wu). A starter ship left drifting 900 wu out falls in within 3 s and doesn't survive.
  - Space rift: a bolt every 1.5–3.5 s. Half of them strike something within 900 wu, picked at random from everything there: the ship, rocks, fragments, loose cargo, shots and missiles. What's struck jumps 150–400 wu in a random direction (the ship with anything it's towing, "RIFT JUMP"). So the more there is round it, the less often the ship is hit; firing at things near it gives the bolts more to strike.
  - Nearby warnings: within 1,800 wu of the black hole "GRAVITY WELL DETECTED", the anomaly "REPULSION FIELD DETECTED", the rift "RIFT LIGHTNING DETECTED" (wording PROPOSED). Once per approach: again only after the ship has been 2,500 wu away. None for the artifact.
  - Scan targets are placed like captures, 2,500–8,000 wu from the station; the gravity ones are kept at least 4,000 wu further from every station. The job goes to any station. Pay ×1.2 artifact, ×1.6 anomaly, ×1.8 rift, **×5 black hole** (was ×2) [DECIDED: rarer and worth significantly more: it's really hard, and it should be]. The black hole comes up **less often**: weight 0.3 against 1 for each of the others (about 9% of scans, was 25%). About half are timed (see above). The board: 30% small packages, 25% heavy packages, 20% scans, 25% captures.
  - Looks: the artifact is a square and a triangle turning against each other; the black hole a black core with a hot rim and a tight accretion swirl of three arms, each wrapping about one and a half turns as it spirals in; the anomaly a bright hexagon with rays streaming outwards; the rift a flickering jagged tear in a violet glow, with arcs crackling off it all the time, motes spiralling in, ripples spreading out like heat haze, and its lightning bolts. Edge arrows ("BLACK HOLE 4.2K · SCAN") and a violet cross on the radar.

### 8.5 Mission Progression **[DECIDED direction; details OPEN]**

- **Reputation gates jobs by risk [DECIDED 2026-12-07]:** every job needs a minimum reputation, higher for riskier jobs (§9.2). Every job type is on offer from the start: **job types no longer open up in turn** [DECIDED 2026-12-07, replacing "start with nothing; rocks unlock deliveries, then rescues, then scans"].

### 8.6 Pirate Jobs: Bounties and Posses **[DECIDED 2026-12-13, from you; numbers PROPOSED]**

Pirates only for now (aliens later). Both count towards **hunter** reputation (§9.2).

**Bounty jobs**
- **Two kinds of target:** a **single pirate**, or a **gang** of up to 5. **Increasingly high bounties.**
- **The bounty** is set by the **size of the gang**, the **class of each ship** and the **skill of each pirate**. Pirates are generated **low-skilled to start with**, so the player stands a chance.
- **Where:** you're given a **general area**, shown as a **circle** in space with an **arrow** to it (like the other jobs' waypoints).
- **When you get close** to the area, the pirates appear, along with **some bystanders**, then **whatever happens, happens**:
  - The pirates appear **just out of sight**, so they don't seem to come from nowhere, but **not so far** that they're far from the circle when you get there.
  - The bystanders are a **random number**, **going about their business**. They give the pirates something to attack (if they decide to), and the randomness of each encounter makes it feel organic.
- **The pirates are highlighted as the bounties:** a **bounty tag** on each (something new).
- **No time limit.**
- **Gangs tend to stick together**, and bounty pirates are **less likely to flee**.
- **Who gets paid:** split **equally per pirate**. For each pirate:
  - **the killing shot** gets **the full share**, even with under 50% of the damage;
  - **more than 50% of the damage** without the killing shot gets **half the share**;
  - otherwise, nothing.

**Posse jobs**
- **Opened by destroying a pirate**, in whatever scenario: **once per game**, by **reputation** (hunter reputation: one pirate's worth must be enough to open them).
- **Smaller bounties**, but **just being involved** in the fight pays. Involved: **within a certain distance of the fight, and firing weapons** (if that's too tricky: at least one hit on a pirate).
- **When you launch**, a group of ships is there: **a new kind of ship, the posse**, whose job is also to destroy the pirate(s). Then you all go off to find the target.
- The posse, like the pirates, can be **any number of ships, of any quality**. **The pay scales with the posse's size against the pirates'.**

**Build notes (PROPOSED, change freely)**
- On the board as **BOUNTY** (red) and **POSSE** (orange), showing how far out the area is. About 1 job in 5 is a bounty (`missions.bountyChance`); once posses are open, about 1 in 8 is a posse (`posseChance`). Half the bounties are a single pirate; gangs are 2–5.
- **The area is bigger [DECIDED, from you, 2026-12-13: about twice the size]:** a circle 3,000 wu across (radius 1,500, `bountyArea`; was 750), out in the field like a capture (2,500–8,000 wu from the station).
- **They appear later [DECIDED, from you, 2026-12-13]**, so they're less likely to get into a fight they'll lose before you arrive: once you're within 300 wu of the circle's edge (`bountyAppear`; it was a screen and a half beyond it), out of sight in the circle (its far side). 1–3 bystanders (`bystandersMin`–`bystandersMax`) appear with them, mining out of sight near the circle.
- **They don't open fire on a bystander unless you're close [DECIDED, from you, 2026-12-13; replacing "they hang around until fired on"]**: otherwise they're pirates as usual (attacking you, a posse, hunting, joining fights). **A bystander they attack evades, at least until you open fire** on them; then it fights or flees as usual. Build notes (PROPOSED): close is within 0.8 of a screen's width of the pirate (`bountyNear`); the bystander evades without firing back or running off; you opening fire means a hit or a near miss of yours on any of that gang.
- The circle is red and dashed, labelled PIRATE AREA (on the radar too until they appear). **It disappears once you reach the area** (when the pirates appear) [from you, 2026-12-17]. Until then the arrow points to it; after, there's a red arrow to each pirate still wanted, the nearest gold and flashing (as the next thing to go to). The bounty tag: red corner brackets round the ship, "BOUNTY 105" over it (on a posse job, "WANTED"); on the radar they're red. "THE 3 PIRATES ARE NEARBY" when they appear. Until they find someone to attack, the pirates circle the middle of the area (halfway out to its edge), a gang in formation on its leader (as the police do), and go back to it between fights.
- **Bounty per pirate [×3, from you, 2026-12-17: combat is dangerous and should pay as such]:** 180 (`bountyBase`; was 60) × its hull's class (√(its price ÷ the cheapest hull's): Standard 1, Dart 1.2, Corvette 1.7, Gunship 2.4, Hulk 3.2) × (1 + 2 × its skill) × (1 + 0.15 × (gang size − 1)), then shared out equally. **Skill** is 0–1, drawn low (about 0.15 ± 0.1 to start, `bountySkill`), and sets its aim: 0 is a bystander's worst, 1 better than the police. A single low-skilled pirate pays about 225–300; a gang of 4 about 1,800–2,250. (A posse's pay comes from the gang's bounty, so it's tripled too.)
- **Paid on the spot**, as each one goes (no need to dock): "BOUNTY +75 CREDS", "HALF BOUNTY (62% OF THE DAMAGE) +37", or "DESTROYED BY SOMEONE ELSE: NO BOUNTY". Damage is shield and hull together. The job ends when every one of them is gone.
- **Reputation** (hunter): the job's reputation, worked out from its bounty like any job's, earned in proportion to the bounty you got. None earned: the job just ends (it doesn't count as failing). Destroying any pirate yourself, job or not, gives 8 hunter reputation (`pirateRep`); posses open at 5 (`posseOpen`), so the first pirate opens them.
- **Bounty pirates' nerve:** their chances of breaking off or running when their side loses a ship are × 0.3 (`gangFlee`).
- **The posse:** 1–4 ships (`posseMin`–`posseMax`), any hull, skill 0.2–0.8. They wait just outside the shield, either side of the way out of your port (leaving it clear); once you're out of the shield, they make for the area in formation, and circle there until the pirates appear. **On the way they keep pace with you [DECIDED, from you, 2026-12-13]:** you not getting any closer, they slow down (and wait); you going ahead of them, they speed up. Build notes (PROPOSED): they hold a place 300 wu nearer the area than you (`pilots.posseLead`), going as fast as you're closing on it plus half the gap a second (`posseCatchUp`), up to 1.3 × their cruise speed (`posseFast`); with your ship gone, they wait. In a fight they take the side against the pirates. **Marked like the pirates [DECIDED, from you, 2026-12-13]:** green corner brackets round each with "POSSE" over it (in place of a battle side's brackets), green on the radar; the ships themselves white, like every ship.
- **Posse pay:** the gang's bounty × 0.8 (`posseCut`), shared equally between the posse and you: so a bigger gang pays more, a bigger posse less. **Involved:** you fired any weapon within a screen (`posseNear`) of one of the pirates. Paid when the last pirate goes, if you were involved; if you weren't, the job fails.
- Losing the ship or abandoning the job fails it, as with any job. The pirates and posse left over go about their business and are taken away once out of sight.
- Bystanders who join a fight with pirates in it take the side against the pirates.

---

## 9. Progression & Economy

- **Credits** come from kills, mission completion, bonus objectives (no damage taken, time bonus) and collected salvage.
- **Hangar** screen: buy modules, fit them to slots, sell old parts, test-fly.
- Each module shows its stats **and mass**, with a live readout of the ship's overall handling (acceleration, turn rate, braking distance).
- **[OPEN]** Progression shape: linear unlocks, a shop with a random selection, or everything available and only cost limits it? See Q-G3.
- **[OPEN]** Is there a power/energy budget as well as mass (for example, engines + weapons can't exceed reactor output)? See Q-S3.

### 9.1 Currency **[DECIDED: fragments in the build; bounties are an IDEA]**

- **Mineral fragments [DECIDED, in the build]:**
  - **2 in 5** asteroid destructions (splits and final destructions) drop a fragment (doubled from 1 in 5).
  - Three types: **Tritium = 10 creds**, **Platinum = 25 creds**, **Diamond = 50 creds**.
  - Fragments look like **little asteroids**, each type with its own colour and kind of outline: tritium is a radioactive-green lumpy rock, platinum a warm silver-grey smooth, round nugget, and diamond a bright ice-white spiky crystal with flickering star glints that now and then flash rainbow. (Real-world colours; platinum and diamond are told apart by the sparkle as much as by colour.)
  - They **throb** strongly (size, brightness and a swelling halo) so they read as pickups.
  - **Radar:** fragments are big, ringed, blinking blips in their mineral colour. Ones beyond radar range sit on the rim.
  - **They don't last [DECIDED]:** a fragment goes after **20 s** (flickering faster over its last 3 s, then a little puff), so the screen doesn't fill up with their arrows.
  - **Pointer arrows:** arrows sit at the **outside edge of the screen** and only show for fragments **outside the viewport**, and **not for fragments more than 1½ screens away** [DECIDED] (so other pilots' mining across the field doesn't fill the edges with arrows). Build notes: measured across and up-and-down separately (a fragment more than 1½ screen widths away sideways, or 1½ screen heights up or down); tuning `fragments.arrowScreens`; the radar still shows them. Each arrow is in the fragment's colour and **labelled with its name**. The **longer the arrow, the further away** the fragment is.
  - Fragments can be shot and destroyed the same way as small asteroids (no creds).
  - Fragments **bounce off things** (asteroids, other fragments) the same as everything else. Flying into one with the ship collects it instead.
  - **Tractor beam:** when the ship is within **a ship's length** of a fragment, a tractor beam locks on and pulls the fragment in.
  - **Upgrade idea [IDEA — from the user]: a true tractor beam.** Point it at a thing and engage it to pull the thing in and collect it, which makes fragments easier to collect.
  - **Collect** a fragment by flying into it. Collecting gives a **big effect** (burst, expanding ring, and floating text naming the pickup and the creds, e.g. "DIAMOND  +50 CREDS") and the creds. It has **no effect on the ship**.
  - The HUD shows the **creds** total only (no per-type counts). Creds reset when the game restarts.
- **Bounties [DECIDED 2026-12-13]:** pirate bounty and posse jobs pay bounties (§8.6).

Open questions for these are Q-E1 and Q-E4.

### 9.2 Reputation **[DECIDED direction; details OPEN]**

- **Reputation is built up over time.** It becomes like a **secondary currency**.
- **Goes down:** crashing into the stations; fluffing missions.
- **Goes up:** destroying rocks (a little); completing missions.
- **How much a mission changes it** is based on the mission's **risk / reward**.
- **[DECIDED 2026-12-07, in the build]:**
  - **Hidden.** The player never sees it; it shows only with the dev panel open (HUD line "REP ...", and on each job in the Job Centre).
  - **Kinds:** **general**, and one for each kind of work: **courier** (deliveries), **researcher** (scans), **rescuer** (captures), **hunter** (pirates and aliens: bounty and posse jobs, and destroying any pirate yourself, §8.6). Built so more kinds can be added. General goes up and down with everything; a job also counts towards its own kind.
  - **Rocks:** 1 point (general) for each rock destroyed.
  - **Jobs:** 5 to 50 points for completing one, by its **risk**, on the same kind of scale as its pay.
  - **Risk is risk to life**, not what failing costs you: the distance, how heavy and dangerous the thing to carry, grab or scan is, volatile cargo. What happens if you run out of time (pays less, fails, fined) doesn't count.
  - **Minimum reputation:** each job needs a minimum reputation, worked out from its risk: riskier jobs need more. It's checked against **all your reputation added together, with the job's own kind counted ×3** (courier for a delivery, researcher for a scan, rescuer for a capture).
  - **Locked jobs are shown** on the board: marked ✕, "✕ MORE REPUTATION" under NEEDS, with no numbers (the reputation stays hidden). Taking one says "CAN'T TAKE THIS JOB: NEEDS MORE REPUTATION".
  - **Failing a job costs a third** of what it would have earned.
  - **The escape pod costs reputation** (general), whether or not you were on a job: you can lose the ship any time. On a job, failing it costs as well.
- PROPOSED (the user to confirm):
  - A time limit counts as risk (rushing), the same whatever happens when it runs out: risk ×1.2.
  - Giving a job up (abandoning it) counts as failing it. A late delivery that still pays counts as completed, for the full reputation.
  - Reputation never goes below 0, so the easiest jobs are always on offer.
  - A new game starts reputation again from nothing.
- Build notes (numbers are placeholders, dev panel "Reputation & achievements"):
  - Risk is the job's pay without the time-limit trait's pay factor, which is replaced by ×1.2 if it has a time limit. Reputation for it = risk × 0.03, held between 5 and 50. Minimum = (its reputation − 10) × 12, at least 0 (×12 so that doing only that kind of work, which counts ×3 plus general, gets there at about the same pace as before). The escape pod loses 15 general (placeholder).
  - Sampling 4,000 jobs: half are worth about 6 or less and need nothing; the top 10% are worth 18 or more (needing about 24); black hole scans are worth 22–50, typically about 36, needing about 310 (8–10 scans if you only scan; other work and rocks help at a third of the rate). About two-thirds of all jobs are open from the start.
- OPEN: the escape pod's amount; crashing into stations; what else general reputation unlocks (other pilots appear above some level).

### 9.3 Achievements **[DECIDED 2026-12-07: the mechanism and the first set; rarities PROPOSED]**

- **Ranked like Steam's**, ready to move onto Steam's achievements later. Steam ranks them by how rare they are (how many players have each one). Until then each has a fixed rarity: **Common**, **Uncommon**, **Rare**, **Very Rare**, **Ultra Rare** (the names the achievement-tracker sites use; Steam itself only marks the rare ones).
- **When you get one:** a pop-up in the top right, over everything (the station menu too), with its badge: a **rounded square with a vector icon** in it, **coloured by its rarity**. "ACHIEVEMENT UNLOCKED · RARITY", its name and how you got it. It slides in, holds about 5 s, and fades; several stack.
- **Kept for good**, across games (in the browser for now). **The counts they need are for one game** [DECIDED 2026-12-08]: rocks destroyed, jobs done, stations visited and so on start again with each new game. (Build note: the escape pod doesn't start a new game, so counts carry on through it. PROPOSED.)
- The set (from the scratchpad; ✱ = hidden, §below). Rarities marked PROPOSED are mine; the rest are the user's:

  | Achievement | How | Rarity |
  |---|---|---|
  | Nee-naw Nee-naw | Rescue an astronaut that has a time limit on it | Uncommon (PROPOSED) |
  | Just in time | Deliver a package with less than 5 seconds to go | Rare (PROPOSED) |
  | We're going to need a bigger boat ✱ | Deliver a package at least twice your ship's weight | Uncommon (PROPOSED) |
  | Rock my World | Destroy 100 rocks | Common (PROPOSED) |
  | Like a Rolling Stone | Visit all the stations | Uncommon (PROPOSED) |
  | Hail thee, Halley | Capture and deliver a comet | Rare (PROPOSED) |
  | Gaze into the Abyss | Scan a black hole | Very Rare (PROPOSED) |
  | Set ad-rift | Scan a rift | Uncommon (PROPOSED) |
  | Old Timer | Live for 100 minutes | Very Rare |
  | Hi Ho, Hi Ho | Mine 100 minerals | Uncommon |
  | Rocket Man | Travel faster than a set speed for 3 seconds | Rare |
  | Work Experience | Complete your first job | Common |
  | Seasoned Professional | Complete 50 jobs | Rare |
  | Fisher of Space | Complete 10 capture jobs | Rare |
  | Interested Party | Complete 10 scan jobs | Rare |
  | Santa's Little Helper | Deliver a package to each station | Rare |
  | Jack of all Trades | Complete one of each type of job | Rare |
  | Reliable Joe | Complete 5 jobs in a row without a failure | Uncommon |
  | Brucey Bonus | Complete a job with a bonus | Uncommon (PROPOSED) |
  | Safe Hands | Deliver a volatile package without it ever reaching red | Rare |
  | Trust me, it's fine ✱ | Deliver a volatile package that's sparking (one scrape from going up) | Very Rare |
  | Speed Demon | Deliver a timed job with more than half the time left | Very Rare |
  | YTS, yeah? | Fail your first job | Common |
  | It was here a second ago! ✱ | Watch a black hole collapse while you're scanning it | Very Rare |
  | He's Dead Jim | Lose an astronaut | Uncommon |
  | Take it out my pay... | Get fined | Common |
  | Demolition Man | Destroy 10 rocks in 5 seconds | Uncommon |
  | My Precious | Collect 5 diamond fragments in a row without letting any escape | Uncommon |
  | Easy Come, Easy Go | Shoot a fragment to pieces | Common |
  | Understudy Constantine? ✱ | Leave 5 job boards in a row without taking a job | Uncommon |
  | Thread the Needle | Fly between two rocks with less than a ship's width either side | Very Rare |
  | Better Late than Never | Deliver a package late | Common (PROPOSED) |
  | Pimp my Ride! | Buy your first weapon | Common (PROPOSED) |
  | Fresh off the Forecourt | Buy a new hull | Common (PROPOSED) |
  | Just What You See Pal... | Own every weapon | Rare (PROPOSED) |
  | Lightweight! ✱ | Fly the Dart with nothing but a tractor beam and finish a retrieval job | Rare |
  | Big Dog | Have 10,000 creds at once | Uncommon (PROPOSED) |
  | I used to be indecisive | Destroy a target with a homing missile that changed target | Uncommon (PROPOSED) |
  | Catapult ✱ | Destroy a capture target by flinging it with the tractor beam | Rare (PROPOSED) |
  | Blue on Blue! | Kill yourself with your own missile blast | Common (PROPOSED) |
  | Die Another Day | Launch the escape pod and survive | Common (PROPOSED) |
  | It's Just a Flesh Wound! | Lose a part to damage and finish the job anyway | Uncommon (PROPOSED) |
  | Moonwalker ✱ | Fly backwards all the way between two stations (don't use forward thrust) | Very Rare (PROPOSED) |
  | Cop Killa | Destroy 5 police ships | Uncommon (PROPOSED) |
  | Neighbourhood Watch | Help an innocent bystander when you haven't been hired to | Uncommon (PROPOSED) |
  | Gun for Hire | Take a job to destroy a pirate | Common (PROPOSED) |
  | First Blood | Destroy your first pirate | Common (PROPOSED) |
  | Rambo | Destroy 10 pirates in total | Uncommon (PROPOSED) |
  | Dead or Alive | Get a full bounty | Common (PROPOSED) |
  | Saddle up... ✱ | Join a posse | Uncommon (PROPOSED) |
  | Most Wanted | Complete a top-tier bounty | Very Rare (PROPOSED) |
  | One Man Army ✱ | Destroy all 5 of a gang yourself | Very Rare (PROPOSED) |
  | Hired Muscle | Complete 10 posse jobs | Rare (PROPOSED) |
  | David and Goliath ✱ | Destroy a Gunship or Hulk while flying the Dart | Rare (PROPOSED) |

- Build notes (how each is read; PROPOSED where the design didn't say, change freely):
  - "Package" means a delivery job (small or heavy), not a capture; so Just in Time, Speed Demon, Safe Hands, Trust Me and Santa's Little Helper are delivery jobs only (Speed Demon: a delivery job's time limit, delivered before it ran out [fixed 2026-12-08: it was also given for late deliveries]).
  - "Visit" means docking there (waking up there after the escape pod counts). Nee-naw: the astronaut's time limit is the one to grapple it.
  - Old Timer: game time since the game started, docked or flying (not while paused).
  - Rocket Man: over 750 wu/s (the cap is 900) for 3 s in flight. Described as "TRAVEL AT NEAR TOP SPEED FOR 3 SECONDS".
  - Santa's Little Helper: a package (a delivery job, small or heavy) delivered to each station [DECIDED 2026-12-08].
  - Jack of all Trades: every type of job on the board: delivery, heavy haul, capture, scan, bounty and posse. **Any new type of job counts too [DECIDED 2026-12-13]** (built so a new kind is included without changing the achievement).
  - Reliable Joe, YTS: a failure is anything that costs you the job: out of time, cargo lost, the ship destroyed, or giving it up.
  - YTS, yeah? [DECIDED 2026-12-08]: only the **first job of the game** failing counts, not the first time you fail a job. **Once you've completed a job, it can't be had in that game** [from you, 2026-12-17]. The counts are in the save, so loading doesn't start them again.
  - Brucey Bonus: the strange artifact's recovery bonus (the only bonus so far).
  - Safe Hands: its strain never reached red (0.4). Trust Me: its strain was at 0.6 or more (sparking hard, past "VOLATILE: EASE OFF") when the station took over docking (the station's hold calms it before you land).
  - It was here a second ago!: the scanner on the black hole, actively scanning, as it runs out of time.
  - He's Dead Jim: an astronaut that dies any way (out of time, or knocked to nothing).
  - My Precious: a diamond fragment that fades away, is shot or falls into a black hole breaks the run.
  - Easy Come, Easy Go: any fragment shot or blown up.
  - Understudy Constantine?: a visit counts when you opened the Job Centre with no job held, and undocked without taking one; taking a job starts the count again.
  - Thread the Needle: a rock on each side of the way you're heading, both alongside the ship, each clear of it by less than the hull's width (measured between their outlines: the first version used the rocks' outer radius, which reaches well past their jagged edges, so tight gaps never counted), flying at 100 wu/s or more. It doesn't count if the ship touches anything (a rock, a station, another ship): there must be no contact for 0.5 s before the pass, during it, or for 0.5 s after leaving the gap (PROPOSED: 0.5 s, `achievements.needleClear`, dev slider).
  - Better Late than Never: a delivery job whose time ran out, on one that pays less when late (the others fail).
  - Pimp my Ride!, Just What You See Pal...: weapons are the cannon, rapid cannon, missile launcher, homing missiles and shockwave; equipment (tractor beam, scanner, escape pod) doesn't count. The starting cannon counts towards owning every weapon.
  - Lightweight!: a capture job ("retrieval") delivered in the Dart, with a tractor beam fitted and nothing else fitted.
  - Big Dog: checked all the time, docked or flying.
  - I used to be indecisive: a homing missile whose target was destroyed, which took another, and destroyed (or broke up) that one.
  - Catapult: the capture job's target is knocked to nothing within 3 s of the tractor beam pulling it or the grapple letting it go.
  - Blue on Blue!: your ship destroyed by the blast of your own missile (launcher or homing).
  - Die Another Day: the escape pod gets you to a station (not into a black hole).
  - It's Just a Flesh Wound!: an engine or hardpoint destroyed while you held the job, and then it's delivered.
  - **Ships [DECIDED, from you, 2026-12-14]:** "destroy" means your killing shot (or ramming it, or a rock you set moving); the counts are for one game, like the rest.
    - Neighbourhood Watch [DECIDED]: you **hit** a pirate while it's attacking a bystander, the **pirate is then destroyed** (by anyone) and the **bystander survives** it; and you're **not on a job to destroy that pirate** (a bounty or posse job for it). Build note: the bystander is alive at the moment the pirate is destroyed. Stray pirates (§7.7, added 2026-12-14 for this) are the usual way to earn it; pirates left over from a job that's ended count too.
    - Gun for Hire: taking a bounty job. Saddle up...: taking a posse job.
    - Dead or Alive: the killing shot on a bounty job's pirate (its whole share).
    - Most Wanted (PROPOSED): "top tier" is a bounty on a gang of 5 (the biggest the board offers), completed with some bounty earned.
    - One Man Army: every one of a gang of 5 (a bounty or posse job's) destroyed by you.
    - Hired Muscle: posse jobs you were paid for.
    - Cop Killa: police destroyed by you. First Blood, Rambo: pirates destroyed by you, job or not.
  - Moonwalker: undock, then dock at a different station without using forward thrust on the way (the station's own docking doesn't count; losing the ship spoils it). Reverse thrust, the side jets and turning are all fine.
  - The numbers are in the dev panel's tuning (`tuning.achievements`).
- Build notes: rarity colours are grey-white, green, blue, purple and gold. Dev panel "Reputation & achievements": grant a chosen achievement (as if earned, with its pop-up), forget all achievements, and show every pop-up. While the dev panel is open, the pop-ups sit to its left.
- **Seeing them all [DECIDED 2026-12-07]:** from the pause menu (§10). Each is shown with its badge, rarity, name and how to get it; ones you have are in their rarity's colour, the rest greyed out and marked LOCKED (still saying how to get them). Ordered **most common first, then alphabetically** [DECIDED 2026-12-07], with the hidden ones at the end of each rarity [DECIDED 2026-12-08]. "3 / 8 UNLOCKED" at the top.
- **Hidden achievements [DECIDED 2026-12-07]:** an achievement can be hidden: until you have it, you can see its icon and name but not what you need to do [name shown: DECIDED 2026-12-08]. The list shows its badge (greyed, like any locked one), rarity and name, with "??? KEEP PLAYING TO FIND IT" (PROPOSED wording) for how to get it. Once you have it, it shows like any other. Build note: `hidden: true` on its entry in `src/data/achievements.ts`. Hidden now: Saddle up..., One Man Army, David and Goliath (2026-12-14), We're going to need a bigger boat, It was here a second ago! (hidden 2026-12-13, in place of Gaze into the Abyss), Catapult (hidden 2026-12-13), Trust me it's fine, Understudy Constantine?, Lightweight!, Moonwalker.
- Ideas for more: `docs/achievement-ideas.md` (a long list for review, nothing decided).

---

## 10. HUD & UI

- **Pause menu [DECIDED 2026-12-07]:** **ESC** (or **P**) in flight. The game stops underneath until you resume. Options: **RESUME** and **ACHIEVEMENTS** (§9.3), more to come. Keyboard-driven like the station menu (W/S or arrows, ENTER/SPACE, ESC back). Build notes: not after game over. **Docked too [DECIDED, from you, 2026-12-14]:** P, or ESC on the station's section list (inside a section ESC still goes back); the world stops while it's open, as in flight.
- **Start menu [DECIDED, from you, 2026-12-13]:** the first thing you see: the **game's name**, **START GAME**, **ACHIEVEMENTS** (added 2026-12-13, as in the pause menu) and **SETTINGS**. Behind it, **a random space station** with ships and rocks **going about their usual business**, and **no sound** (the world's; the menu's own clicks are heard). Since 2026-12-14: **NEW GAME** (choose a mode) and **LOAD GAME** in place of START GAME (see Saved games, below).
- **Saved games [DECIDED, from you, 2026-12-14]:** a new game is played in one of three **modes**, and there are **5 save slots**.
  - **The start menu:** **NEW GAME** (in place of START GAME) asks how the game saves: **PERMADEATH**, **AUTO-SAVE** or **MANUAL SAVE** (each with a line saying what it means; wording PROPOSED). The game takes the first empty slot; if all five are full, you choose one to replace ("are you sure?"; NO chosen to start with). The slot is emptied as the game starts. **LOAD GAME** lists the saved games.
  - **A slot shows** [from you]: its number, the mode, the date and time it was saved, the ship, the station, creds and play time (on two lines).
  - **Permadeath:** no saving while you play. **Quitting at a station saves it** automatically (QUIT TO MENU while docked; the "are you sure?" says so). **Death wipes it.** Quitting in flight doesn't save (the "are you sure?" says only quitting at a station does, and that this game will be lost). **Loading a permadeath save uses it up [DECIDED, from you, 2026-12-14]:** it's removed from its slot as it loads, so the game survives only by quitting at a station again (no quitting in flight to dodge a death and reloading).
  - **Auto-save:** saved **every time you dock** (and when the escape pod wakes you at a station). "GAME SAVED" in the station's message list.
  - **Manual save:** **SAVE GAME** in the station menu (above UNDOCK), **only when docked** [from you]. In a manual-save game, and **in an auto-save game too** [from you, 2026-12-17]: buy ammo, weapons and so on, then save before leaving, so you don't have to do it again. "GAME SAVED" in the station's message list.
  - **Dying [from you]:** in auto-save or manual save, game over offers **RETURN TO LAST SAVE** or **RETURN TO MENU** (only the menu if the game was never saved). Permadeath: only RETURN TO MENU ("PERMADEATH: THIS GAME IS OVER FOR GOOD"). This replaces the old RESTART button. The quit-to-menu "are you sure?" says what quitting loses in each mode (wording PROPOSED).
  - **Everything is saved** [from you: "the whole state"]: every rock (where, which way, its spin), every other ship and what it's doing, the jobs (the board and the one you hold), battles, cargo and anomalies out in space, your ship, what you own and have fitted, ammo, creds, reputation, play time. Loading puts it back exactly (headless test: saved, loaded and saved again, identical).
  - **Achievements [from you]:** what you've **unlocked carries over** (it's not in a save: loading never takes one away). The **counts towards them are part of the save**: you don't have to get one in a single sitting, but you do have to get it **without dying** (dying sends you back to the last save, counts and all).
  - Saves are kept **in the browser** (this browser on this computer). About 0.8 MB each, squeezed.
- **Settings [DECIDED, from you, 2026-12-13]:** in **both** the start menu and the pause menu (pause: RESUME, ACHIEVEMENTS, SETTINGS, QUIT TO MENU), and **exactly the same** in each:
  - **Controls:** the list of controls (remapping later). The controls list **moved here** from the in-flight help (H), which is gone.
  - **Sound:** the volume (other options later). PROPOSED: a bar of ten, A / D (or the arrows, or a click on the bar) in 10% steps, one segment each.
- **Quit to menu [DECIDED, from you, 2026-12-13]:** in the pause menu, with an "are you sure?" (NO, KEEP PLAYING chosen to start with; YES, QUIT TO MENU ends the game and goes back to the start menu). The ACHIEVEMENTS option no longer shows the count (the achievements screen still does).
- **The start and pause menus look identical [DECIDED, from you, 2026-12-13]:** drawn by the same code (`src/ui/menu.ts`), the same panel over the dimmed game. Build notes (PROPOSED): the start menu's title is the game's name, larger, in cyan; behind it, your ship is parked out of sight (docked at the home station) and nothing counts for you (no achievements); START begins a new game as before. The reel recordings (`?reel`) skip the start menu; **it isn't in the highlights reel** (from you, 2026-12-13).

- All HUD drawn in vector style: shield bar, credits, score, weapon/ammo, assist status.
- **Velocity indicator:** a vector arrow from the ship showing the direction and size of drift. This is vital for flying with momentum. **[PROPOSED: always on, can be toggled]**
- **Off-screen indicators:** edge-of-screen arrows pointing at objectives and threats.
- **Scanner:** a minimap (see §3.4).
- **Dev overlay:** physics numbers, thrust per axis, mass, FPS, collision shapes.

---

## 11. Technical Approach

### 11.1 Platform **[DECIDED]**

- **Browser first: JavaScript/TypeScript running in a web page.** Quick to iterate, nothing to install, easy to share.
- **Built so it can be moved to Godot later** if the project grows.

### 11.2 Proposed Stack **[PROPOSED]**

| Concern | Proposal | Why |
|---|---|---|
| Language | **TypeScript** | Types make the data model (modules, slots, stats) easier to keep straight; ports cleanly to GDScript or C# |
| Build/dev server | **Vite** | Instant reload, almost no config |
| Rendering | **Canvas 2D** to start (additive blending + `shadowBlur` for glow) → **WebGL** (raw or a thin library) if glow or particle count needs it | Canvas is the quickest way to get lines on screen |
| Physics | **Own lightweight physics** (rigid bodies, polygon collision via SAT, impulse response) | Full control over feel; small scope; Godot would replace it with its own anyway |
| Audio | Web Audio API, synthesised sounds | No asset pipeline needed |
| Data | JSON (or TS objects) for ships, modules, weapons, tuning | Data carries straight over to Godot resources |

### 11.3 Architecture Principles (for portability) **[PROPOSED]**

1. **Keep the simulation separate from rendering.** The game state updates on a **fixed timestep** (for example 120 Hz) with no knowledge of the canvas. The renderer only reads state.
2. **Input → Actions.** Raw keys map to abstract actions (`thrust_forward`, `strafe_left`, `auto_stop`). Godot works the same way with its InputMap.
3. **Data-driven content.** Modules, weapons and hull layouts are data. Code defines *behaviours*, data defines *instances*.
4. **Entity + components** (a light version, not a full ECS): `Transform`, `RigidBody`, `Collider`, `VectorShape`, `ThrusterSet`, `Weapon`, `Health`, etc. These map naturally onto Godot nodes.
5. **Vector shapes as data:** every visual is a list of polylines in local space, with a colour and glow strength. The same data can drive Godot's `Line2D` or a custom `_draw()`.
6. **Live tuning:** every physics constant can be changed at runtime from a dev panel (for example lil-gui), and you can export the current values to JSON.

> Realistically, moving to Godot would mean **rewriting the code but keeping the design, data and tuning numbers**. That is fine. The browser build is the prototype that proves the design.

### 11.4 Saved games (how they're built) **[PROPOSED]**

- `src/sim/saves.ts` writes the whole game down: it walks every object reachable from the Game (ships, stations, pilots, jobs, battles, Maps and Sets) and writes each once, pointing at it by number from everywhere else, so the web of references comes back as it was. Plain objects pointed at from only one place (a rock's position) are written in place. The fixed game data (hulls, station designs, weapons, cargo, tuning) is named, not copied.
- Each kind of object (class) is listed in saves.ts and rebuilt from a fresh one, with what was saved written over it: a field added to the game since a save was made starts with its usual value. A new class in the game world needs adding to that list (saving throws, naming it, if not). A save can't hold functions (it throws).
- Loading writes into the live game and its parts (the same Ship, Pilots, Missions...), so the screen and sound keep working on them. Unlocked achievements are kept from before the load.
- **Surviving changes to the game [DECIDED, from you, 2026-12-14: make loading tolerant of small tweaks; the game's still in development, so saves won't always work]:** fixed game data is named by id (or name) within its list, not its place in it, so a list put in a new order still loads; game data that's gone, or a saved value that's now the wrong kind, leaves that field with its usual value (a warning in the console); a kind of object the game no longer has loads as plain data; a field it can't write is skipped. A save that still won't load: back to the start menu (the world started afresh behind it) with "THAT GAME COULD NOT BE LOADED. THE GAME HAS CHANGED SINCE IT WAS SAVED (IT IS STILL IN DEVELOPMENT)." (wording PROPOSED). Tested with a save edited to have each of those changes, and with a broken one.
- Stored in IndexedDB, gzipped (about 0.8 MB with 2,500 rocks and 27 ships; 2.5 MB unsqueezed); each slot's summary is in localStorage, so the lists show at once.

---

## 12. Roadmap

### Phase 1 — Find the Fun: Simple Asteroids ⭐ *current focus*

**Goal:** a simple asteroids game with our flight model that is fun to play before anything is added to it. Find the initial settings.

Built:
- [x] Project skeleton (Vite + TS), fixed-timestep loop (120 Hz), keyboard input mapped to actions
- [x] Vector renderer with glow, phosphor trails, starfield + grid
- [x] One fixed ship: forward, reverse, strafe, rotate, with mass and inertia (no drag; spin carries on)
- [x] Visible thruster flames and exhaust
- [x] Large wrapping world, camera with deadzone and look-ahead, velocity arrow, scanner
- [x] Simple cannon
- [x] Asteroids split down 3 levels (large → 2 medium → 2 small → destroyed)
- [x] More asteroids, some faster
- [x] Shields and collisions (bounce, spin, shield drain)
- [x] Hull under the shield, engine loss, ship destruction, game over and restart
- [x] Tuning panel for the ship, gun, asteroids, physics, camera and visuals, with save/load/reset
- [ ] **Playtest and tune** ← next

Taken out for now (see §5.4–5.6): module loadout and bays, auto-stop, rotation/drift dampers, orbit lock.

**Done when:** it's fun to fly and shoot with nothing else added.

### Phase 2 — Shoot Rocks
Pulse gun, splitting asteroids, shields and collision damage, explosions and juice, score, a basic Clear Field mission, sector boundary.

### Phase 3 — Variety
More weapons (cone, homing, impact), first enemy types, planets and gravity, protected objects, Debris Clean-up mission.

### Phase 4 — The Loop
Credits, hangar/shop, mission select, tether and capture missions, audio and music pass.

### Phase 5 — Maybe
Godot port, more content, procedural sectors, polish.

---

## 13. Tuning Reference (starting values: the user's playtested set, 2026-12-04) **[PROPOSED — expect constant change]**

Units: world units (wu, roughly 1 px at zoom 1) and seconds.

| Parameter | Start value | Notes |
|---|---|---|
| Ship mass | 7 | Halved so the ship bounces off rocks more; thrust and torque halved with it so handling is unchanged |
| Forward thrust | 2075 | → ~296 wu/s² |
| Reverse thrust | 725 | → ~104 wu/s² |
| Strafe thrust | 520 | → ~74 wu/s² |
| Turn torque | 10100 | Inertia = mass × 350 → ~236°/s² |
| Bullet speed / life / max on screen | 750 wu/s / 1.1 s / 4 | One shot per press; bullets add ship velocity |
| Asteroid radii (large / medium / small) | 177 / 79 / 26 | 2,475 rocks at start (the original 99 per 6,000² world, at the same density), mixed sizes; split kick 130 wu/s |
| Asteroid speeds (large / medium / small) | 10–60 / 20–110 / 30–295 wu/s | |
| Linear drag | 0 | Newtonian; damping only via the drift damper module |
| Camera view height | 1250 wu | Ship drawn at 1.6× its data scale |
| Camera lag | 0.4 s of velocity (max 350 wu) | Kept inside the deadzone (35% of half-screen) |
| Restitution (bounce) | 0.5 | |
| Shield | 100 | No regen, no damage threshold, damage = jolt × 0.33 (as a Class 2 ship would take it, whatever the hull) (was impact speed × 0.5; see §5.10) |
| Hull | 50 | Half the shield |
| Damage cooldown | 0.75 s | After a damaging hit, no more damage for this long |
| Visuals | Phosphor trails 0.65, bloom 0.25 | Velocity arrow off, explosion pixels ×2 |

---

## 14. Open Questions

Grouped by area. ⭐ = must be answered before or during Phase 1.

### Game structure (G)
- **Q-G1** Campaign of hand-made missions, endless procedural sectors, or a mix?
- **Q-G3** Progression: linear unlocks, a shop, or everything open and limited by credits?
- ~~**Q-G4** Lives/continues or one life per mission? Is there a score-attack mode?~~ **Answered [from you, 2026-12-14]:** each game has **one life, always**; escape pods and saved games are what stand in for lives (§5.10, §10). (A score-attack mode: still open.)
- **Q-G5** A final title, if it's ever released? (Working title "Delta-V", pencilled in 2026-12-05; was "asteroids-2000". The repo keeps the old name for now.)

### Flight (F)
- **Q-F4** Orbit lock: do forward/reverse adjust the radius while locked? Can the anchor be a moving object? *(Settle by playtesting, once orbit options come back.)*
- **Q-F9** Orbit lock: how do you increase and decrease speed round the orbit while locked?
- **Q-F10** What exactly separates orbital drift from orbit lock on objects?
- **Q-F3b** Auto-stop: which braking styles (hold attitude, flip and burn, automatic choice, forced) become player options or upgrades?
- **Q-F5** Does module position matter (moment of inertia, balance)?
- **Q-F7** Should keyboard thrust kick in at full power instantly, or ramp up over a fraction of a second (spool-up)?
- **Q-F8** Is there a boost/afterburner with a resource cost?

### Controls (C)
- **Q-C3** Can players rebind keys or link thrusters to axes in the hangar, or is linking fixed by the module?

### Ship (S)
- ~~**Q-S1** Multiple hulls or one upgradeable hull?~~ Multiple hulls you buy (§5.11).
- **Q-S3** Is there a power/energy budget alongside mass?
- **Q-S6** The ship's look: what should it look like, and how should it show its engines and other parts? (The engine and thruster effects are right as they are.)
- **Q-S5** Bays: do we want them? How many? Is there a real distinction between systems and assists?
- **Q-S4** How much should the ship's appearance change: subtle details or a dramatically different silhouette?

### Weapons (W)
- ~~**Q-W1** Should weapons have recoil?~~ Missiles do (§6.1).
- ~~**Q-W2** Ammo, energy, heat or just cooldowns?~~ Ammo per weapon (cannon and rapid cannon share); the shockwave has an energy bar.
- ~~**Q-W3** How many weapon slots, and how many fire at once?~~ 1–3 mounts by hull; cycle between them; the cannon takes one (§5.11).
- **Q-W4** Fixed forward only, or are turrets/auto-aim allowed?
- **Q-W5** Should a shot's damage depend on how fast it hits? **[From you, 2026-12-17: static for now; consider later, scaled with speed, not speed squared.]** Today every cannon shot does the same (35 to a ship, 1 to a rock), though it carries the ship's velocity. Scaled with the impact speed (relative to the target), a shot fired while charging at 300 would do 49 (1,050 ÷ 750 × 35), and one fired while running away at 300 would do 21. (Collisions already scale with the closing speed: §5.10.)

### World & Missions (M)
- ~~**Q-M1** Tether physics: rope (slack possible) or rigid rod? Can you fling cargo? Can cargo take damage?~~ **Answered:** a rigid bar; release it and it flies on, so yes; towed cargo takes knock damage (§8.1, §8.3).
- **Q-M2** Does gravity affect projectiles?
- **Q-M3** Planet surface contact: bounce + damage, or instant death?
- **Q-M4** Enemy roster: which three to build first?
- **Q-M5** Clear below a level: what is measured (rock count, total mass, something else), and is the level fixed per mission?
- **Q-M6** Station repair: what happens if you're knocked off the dock or leave early? Can you be attacked while docked?
- ~~**Q-M7** Volatile packages: how does a package stop being volatile (time below the g limit?), and how long can it stay volatile before it explodes? Does the explosion hurt the ship?~~ **Answered:** strain builds above the g limit (faster the further over) and recovers below it; it explodes at full strain; the explosion damages the ship (§8.3).
- **Q-M8** Pirates, invasion, frigate: how do these differ from each other in play?
- **Q-M9** With no need to hold still to scan, is the black hole still enough of a skill test? (Gravity, the core's damage or the scan cone could be tuned.)

### Economy (E)
- **Q-E1** How likely is each fragment type to drop? *(The build uses equal chances; there are dev panel weights.)*
- ~~**Q-E4** Do creds carry over between games, or reset on restart as they do now?~~ **Answered [from you, 2026-12-14]:** creds **never** carry over between games: each new game starts from nothing (a loaded game has what it was saved with).

### Tech (T)
- **Q-T1** Canvas 2D first, or go straight to WebGL for glow and particle headroom?
- **Q-T2** Our own physics or a library (e.g. Planck.js)? *(Proposal: our own.)*

---

## 15. Decision Log

| Date | Decision | Notes |
|---|---|---|
| 2026-12-04 | Document created from initial brain dump | All initial concepts captured. Vector look, no-wrap large world, 4-axis flight, modular ship, browser first |
| 2026-12-04 | Working title: **asteroids-2000** | Q-G5 (final title only matters if released) |
| 2026-12-04 | Newtonian physics in a vacuum, no drag; drift damper is a module the player can switch on and off | Q-F1 |
| 2026-12-04 | Rotation carries on until countered; rotation damper is a module the player can switch on and off | Q-F2 |
| 2026-12-04 | Auto-stop braking style depends on the engines installed | Q-F3 |
| 2026-12-04 | Orbit lock turns the ship to face the anchor; radius control via forward/reverse left to playtesting | Q-F4 (partly) |
| 2026-12-04 | Abstract per-axis thrust to start; store thruster positions and directions for a possible per-thruster model later | Q-F6 |
| 2026-12-04 | Keyboard only, old school. No mouse aim, no gamepad | Q-C1, Q-C2 |
| 2026-12-04 | World edges set per scenario: large-scale wrap, wrap in one direction (e.g. over a planet surface) or effectively infinite. Never an arbitrary wall; any boundary is explained in the world | Q-G2 |
| 2026-12-04 | Phase 1 sandbox built | See §12 checklist. Implementation choices below are provisional, so revisit them after playtesting |
| 2026-12-04 | Three system bays for four assist modules | Builds a trade-off in from the start (you can't fit every assist) |
| 2026-12-04 | Hull has a small built-in gyro | You can always turn slowly, even with no RCS fitted |
| 2026-12-04 | Strafe thrust is tracked per side | A single aux pod gives one-way strafe; asymmetric builds handle asymmetrically |
| 2026-12-04 | Collisions drain shield but don't kill yet | 0-shield outcome is still Q-S2 |
| 2026-12-04 | Rewind to a simple asteroids game to find the fun | Removed from the build: module loadout and bays, auto-stop, dampers, orbit lock. Recorded as ideas in §5.4–5.6. Added: pea shooter, 3-level asteroid splitting, more and faster asteroids. Kept: shields and collisions |
| 2026-12-04 | Orbit lock on objects and orbital drift are two distinct options | Orbit lock is the more advanced one. Speed control while locked is open (Q-F9) |
| 2026-12-04 | The overall look is liked, and the engine/thruster effects are spot on | The ship design itself, and how it shows its engines and other parts, is still open (Q-S6) |
| 2026-12-04 | Adopted the user's playtested tuning as the default starting settings | Bigger large/medium rocks, 99 rocks, faster small rocks, harder split kick; shield takes full impact damage with no regen; stronger phosphor trails, softer bloom, velocity arrow off, double explosion pixels. Values in §13 |
| 2026-12-04 | Shield out → hull damage and engine loss → game over (answers Q-S2) | Hull holds a quarter of the shield. A hit can drain the shield and damage the hull at once. Each new collision with the shield out destroys the engine nearest the contact. Hull at maximum damage = ship destroyed, game over, Restart button |
| 2026-12-04 | Scraping a rock with the shield out can destroy engines on that side | Implemented as: any engine within a set reach of the contact point while scraping is destroyed |
| 2026-12-04 | Hull doubled; lightning on shield hits; yellow/red alert behind the screen | Hull 25 → 50. Lightning about twice the ship's size. Yellow alert when the shield is low, red when it's out |
| 2026-12-04 | Lighter ship and a damage cooldown; simpler alert emblem | Damage was too punishing. Ship mass halved (handling kept the same) so it bounces off more. Damage can only land once per cooldown (start 0.75 s) |
| 2026-12-04 | Alert emblem is a vertical/horizontal cross made of bars that taper towards the tips | Replaces the dome emblem |
| 2026-12-04 | Camera lags the ship instead of leading it | As you move, the ship drifts towards the edge it's heading for |
| 2026-12-04 | Mission ideas recorded | Clear below a level, station repair (dock and wait), package delivery (with volatile packages), pirates, invasion, large frigate. See §8.2 |
| 2026-12-04 | Currency ideas recorded | Mineral fragments dropped by asteroids (shootable like small rocks, collected by flying into them for a big effect and currency), and bounties for missions, pirates, etc. See §9.1 |
| 2026-12-04 | Mineral fragments added to the game | 1 in 5 destructions drop one; tritium 10, platinum 25, diamond 50 creds; collected by flying into them with no effect on the ship; distinct colours and shapes; creds counter on the HUD |
| 2026-12-04 | Fragments made obvious pickups | Rock-like shapes per type, strong throb, radar blips, pointer arrows (length = distance), pickup text names the mineral and says CREDS |
| 2026-12-04 | Fragments bounce off things like everything else | Asteroids and other fragments; the ship still collects them on contact |
| 2026-12-04 | Station idea recorded | Circular shields that rocks bounce off, with effects as the station works to hold position. See §7.6 |
| 2026-12-04 | Design doc moved to docs/DESIGN.md | |
| 2026-12-04 | Fragment colours follow the real minerals | Tritium green; platinum warm silver-grey; diamond ice-white with sparkle glints (was violet) |
| 2026-12-04 | First station built | Slow approach passes the shield; slow, lined-up entry to the port docks; while docked the shield restores and a Buy / Missions / Undock menu appears; undocking pushes the ship slowly back; one station at a random spot. See §7.6 |
| 2026-12-04 | Tractor beam for fragments | Within a ship's length, the fragment is pulled in |
| 2026-12-04 | Station shield pulses with electrical arcs on impact; pointer arrows moved to screen edge | Arrows only for things outside the viewport, labelled with what they point to |
| 2026-12-04 | Station redesigned as a 2000s solar-panel-and-capsules station; player weapons interact with its shield | Truss, four solar wings, node, two capsules, docking adapter. Bullets stop at the shield (either way) with the shield reaction |
| 2026-12-04 | "Approach slowly" warning for the station | Alert-style emblem, only when heading towards the station too fast for its shield |
| 2026-12-04 | Screenshot gallery added | docs/screenshots/ |
| 2026-12-04 | Limited ammo; full-screen station menu (Armoury, Repair Bay, Shipyard, Job Centre); dev panel removed from the live game; HUD shows creds only | 100 shots to start, 5 creds per 50 shots; full hull rebuild 100 creds, charged by share of damage. Dev panel and zero-motion key are dev-build only |
| 2026-12-04 | Shields and hull twice as effective at taking damage | Done by halving damage per hit (impact speed × 0.5) |
| 2026-12-04 | Docking: the station takes control and guides the ship in | Replaces the manual slow, lined-up entry |
| 2026-12-04 | Upgrade idea: a true tractor beam | Point and engage to collect things. See §9.1 |
| 2026-12-04 | Repair Bay repairs engines too, with a ship diagram | Main engine 20 creds, manoeuvring jets 10 each, hull as before |
| 2026-12-04 | Fragment drops doubled | 2 in 5 destructions |
| 2026-12-04 | Mission ideas: races and scanning | Point-to-point race / urgent delivery, lap races; scan an anomaly, planet or moon (point at it, stationary, for x seconds). Anomalies: black hole, anti-gravity, space rift. See §8.2 |
| 2026-12-04 | Station only takes control for docking when the ship's nose and the port are within a 60° arc | |
| 2026-12-04 | Five hulls to buy at the Shipyard | Small, light, fast and fragile up to a big, heavy hulk with more manoeuvring jets and more hull, slow to manoeuvre; shape and size show it. Names, prices and numbers are placeholders. See §5.11 |
| 2026-12-04 | Collision damage based on the ship's jolt (its change in velocity), so mass counts | Replaces damage from closing speed alone, which ignored mass |
| 2026-12-04 | Dev shortcuts: T teleports to the station, C adds 100 creds | Dev build only, and only while the dev panel is open |
| 2026-12-04 | Hull repair price scales with the damage taken | Charged per point of hull damage, so bigger hulls cost more to rebuild (was 100 creds for a full rebuild of any hull) |
| 2026-12-04 | Hulls have mounts for weapons and equipment: Class 1 has 1, Classes 2–4 have 2, Class 5 has 3 | The tractor beam uses a mount but isn't a weapon. Name for a mount still open |
| 2026-12-04 | Mounts: the pea shooter takes one; cycle between fitted items; fit at stations only; everything bought is kept in storage | Linking mounts to fire together is an idea |
| 2026-12-04 | Destroyed parts announced on screen | Name + DESTROYED, small and red, expanding across the screen as it lightens |
| 2026-12-04 | Linking mounts | Same weapon only; set at the station; linked homing missiles each take the next target in the cone, with a target box for each |
| 2026-12-04 | Asteroids take damage before splitting | A single pea-shooter hit doesn't break the largest rock |
| 2026-12-04 | Dev shortcut: X destroys a random engine | Dev build, dev panel open only |
| 2026-12-04 | Dying returns you to the last station you docked at, as you left it, with half the creds | Not built yet |
| 2026-12-04 | Weapons revised | No linking of mounts (replaces the linking decision); homing targets the first thing in the cone automatically, LEFT SHIFT switches, no cone drawn; both missiles do more damage; shockwave runs on an energy bar (cooldown when drained, refills once switched off), reaches further, drawn wavy; pea shooter and rapid pea shooter share ammo |
| 2026-12-04 | Weapons decided: pea shooter, rapid pea shooter, missiles, homing missiles, shockwave; tractor beam as equipment | Own ammo each (shockwave on a cooldown); missiles have recoil and an area effect that hurts you and knocks rocks about; homing: lock holds, no firing without a target, weaker with a smaller blast, lock times out, powered like the ship. TAB cycles weapons, LEFT SHIFT cycles targets. Numbers are placeholders. See §6.1 |
| 2026-12-05 | Bigger world with 5 named stations in fixed places; start near one | World 5× bigger each way, same asteroid density for now. Names and positions are placeholders. See §7.1, §7.6 |
| 2026-12-05 | Delivery jobs: small package to station X, optionally within a time | Jobs are built from parts (package size, volatility, time bound, multiple stops, ...). Running out of time can mean late pays less, fails, or fails + fine; more risk, more pay. Small packages don't affect the ship; one job at a time. See §8.3 |
| 2026-12-05 | You can't take a job with a fine unless you have the creds to pay the fine | See §8.3 |
| 2026-12-05 | 5 second grace after undocking before a station will take you in again | Replaces having to back off past the capture range |
| 2026-12-05 | Destroying a rock has a 1 in 5 chance of spawning a new one off screen | See §7.1 |
| 2026-12-05 | Keep the number of rocks fairly steady | Respawned rocks' size mix changed to 60% large, 20% medium, 20% small, so the total amount of rock holds steady. See §7.1 |
| 2026-12-05 | Presentation: vector typeface, messages you fly through, LCD-style vector numbers, early-80s digital feel | The engine is working well; the typeface and HUD are what's not right. See §3.6 |
| 2026-12-05 | Each station a slightly different contemporary-space-station design; different sizes, multiple docking ports | See §7.6 |
| 2026-12-05 | More ships to come: fighter, dart, corvette, frigate, hauler. Shipyard to add wings, beef up engines and swap body parts on a core body | 80s-arcade-style ships in vector. See §5.12 |
| 2026-12-05 | Stations built from parts that combine in different ways, so they can later be generated from a seed | Five different designs, two with more than one port. See §7.6 |
| 2026-12-05 | Job timers stop at game over | See §8.3 |
| 2026-12-05 | Tractor beam also pulls rocks, which pulls the ship too; a pulling animation; animation and pull fade with distance | See §6.1 |
| 2026-12-05 | New jobs: deliver a heavy package (leaves on the grapple), and capture an object (satellite, stranded ship, rare element, astronaut, each a different weight) and deliver it; needs a tractor beam | Timed captures: the object is lost if time runs out before it's grappled. Grapple by tractor, release with a key, dock with it attached. See §8.3 |
| 2026-12-05 | The grapple is a solid bar; the cargo has mass and the ship and cargo affect each other (as in Thrust) | See §8.3 |
| 2026-12-05 | Volatile cargo (packages and rescues): towed things take knock damage; volatile ones explode at zero, damaging the ship; too much g-force over time makes them go critical, below the limit they recover; strain is animated | Only towed things take knocks. See §8.3 |
| 2026-12-05 | Grapple jobs get at least 3 times the time | Build: their whole limit × 3 (dev panel "Time: grapple jobs ×"). See §8.3 |
| 2026-12-05 | Show a grapple job's weight and warn if it will significantly affect your ship; more events use the expanding text (e.g. grapple attached); no always-on circle round volatile things | See §8.3 |
| 2026-12-05 | Tidied §8.1/§8.2 and answered Q-M1 and Q-M7 to match what's built | |
| 2026-12-05 | Scan jobs: strange artifact (no effect), black hole (pulls in), anomaly (pushes away), space rift (lightning jumps you). Needs a scanner in a hardpoint; dock at a station with the data to be paid | More artifacts to come. See §8.4 |
| 2026-12-05 | Mission types open up as you progress: nothing at first, then deliveries after destroying enough rocks, then rescues, then scans... | Not built yet. See §8.5 |
| 2026-12-05 | Scan progress shows near the ship (bar plus time left), not on the HUD, with a countdown in expanding text. Black hole spirals tighter | See §8.4 |
| 2026-12-05 | Working title pencilled in: **Delta-V** (was asteroids-2000) | Shown in the game and page title. The repo is not renamed for now. Q-G5 |
| 2026-12-05 | Timed scans: the event ends when time runs out (animated), so only "fails" or "fails + fine", no late pay. Strange artifacts: 1 in 3 offer double pay for recovering them after scanning. Expired captures and events say what happened (e.g. ASTRONAUT DEAD). Black hole and anomaly gravity reduced so they can be scanned | See §8.3, §8.4 |
| 2026-12-05 | The black hole scan stays a skill test: you feather reverse thrust to hold still, with jeopardy if you get too close | Not loosened. See §8.4 |
| 2026-12-05 | Reputation: built over time, a secondary currency. Down for crashing into stations and fluffing missions; up for destroying rocks (a little) and completing missions, by the mission's risk/reward | Not built yet. See §9.2 |
| 2026-12-05 | HUD: no tagline, speed, spin or rock count; dev shortcuts only while the dev panel is open | |
| 2026-12-05 | Scanner: no need to hold still, only to keep the target in the cone. Fragments last 20 s. The next step of a job is gold with a flashing arrow (a plain delivery's too). The rift's lightning strikes anything near it, shots and missiles included, and has more effects. A burst of radiation when something falls into a black hole, which takes medium and large rocks sooner. "GRAVITY WELL DETECTED" and suchlike near events | See §8.3, §8.4, §9.1. Q-M9 |
| 2026-12-05 | Shockwave uses its energy faster (60/s, was 40) and recharges slower (20/s, was 35). Its damage sparks come from random points on the face being hit. The black hole's radiation is a pulse of energy, not particles | See §6.1, §8.4 |
| 2026-12-06 | Station screens reworked (option B of the drafts): Armoury and Repair Bay put the ship in the middle with boxes pointing at its parts; Armoury split into weapons, tools and ammo, and buying asks which hardpoint to fit it to; Job Centre is a list with the selected job's detail split into route (with a map), time limit, contract, warnings and needs. The pea shooter is renamed the **cannon** (and the rapid cannon, and cannon ammo) | See §6.1, §7.6 |
| 2026-12-06 | Escape pod: a tool (500 creds, takes a hardpoint). When the ship is destroyed it ejects and floats away, the screen fades, and you're at the nearest station in the same ship; the weapons you had fitted, and their ammo, are gone; you always keep at least one cannon and 50 cannon rounds. "SHIP DESTROYED" flies towards you whenever the ship is destroyed | Without a pod it's still game over. See §5.10, §6.1 |
| 2026-12-06 | Black hole: the pulse when something is swallowed toned down (about 30% smaller, dimmer); things are swallowed a little closer in (rocks: 0.7 of the core, was 0.8, plus 0.45 of a medium/large rock's radius, was 0.6) | See §8.4 |
| 2026-12-06 | Escape pod: ejects away from other objects where it can, then bounces off and pushes things like any other body; a little puff of its jet as it launches | See §5.10 |
| 2026-12-06 | Escape pod: ESCAPE POD LAUNCHED message; "THE ESCAPE POD SAVED YOUR LIFE..." at the station; a pod that falls into a black hole is still game over. Black hole scan jobs rarer (weight 0.3, about 9% of scans) and pay ×5 (was ×2). Screen messages keep their line; job messages all listed (up to 4); busy moments overlapping is intended | See §5.10, §8.4 |
| 2026-12-07 | Escape pod caught in an orbit round a black hole that misses the core: a time limit (8 s), then saved. Capture objects (and a recovered artifact) have a little spin and drift. New capture: the comet, flying straight with no spin, coma and tails, harder and pays ×2.5 | See §5.10, §8.3 |
| 2026-12-07 | Comet effects turned down slightly, with particles coming off the tail. Reel: the escape pod shot cuts at black; the shockwave shot has rocks all round; one black hole shot, which collapses as the countdown reaches 2, then the title | See §8.3, HIGHLIGHTS-REEL.md |
| 2026-12-07 | Station approach warning: DANGER / STATION COLLISION WARNING, fading in and out (replaces the chevrons); the station's landing lights pulse bright red. Shots end visibly at their range. Homing: the lock drops outside a wider cone or range; a missile whose target is destroyed takes the next. (The black hole's collapse already fails the job: "OUT OF TIME: BLACK HOLE COLLAPSED: JOB FAILED") | See §7.6, §6.1 |
| 2026-12-07 | Reputation: hidden (dev panel only); general plus courier, researcher, rescuer, hunter, room for more; 1 per rock; jobs 5–50 by risk (risk to life, not what failing costs); each job needs a minimum reputation by its risk; failing costs a third | See §9.2 (some details PROPOSED) |
| 2026-12-07 | Achievements: ranked like Steam's; a pop-up with a rounded-square badge, vector icon, coloured by rarity; the first eight from the scratchpad | See §9.3 |
| 2026-12-07 | Locked jobs shown on the board (no numbers). Six jobs on a board (was 4). A job's minimum reputation is checked against all your reputation, with its own kind ×3. The escape pod costs reputation, job or not. Job types no longer open up in turn. Collision warning smaller, its second line bigger with more space | See §8.5, §9.2, §7.6 |
| 2026-12-07 | Pause menu (ESC or P in flight): RESUME and ACHIEVEMENTS, which lists every achievement, locked ones greyed out | See §10, §9.3 |
| 2026-12-07 | Hidden achievements: the icon shows, but not what it's for, until you have it. A list of achievement ideas for review | See §9.3, achievement-ideas.md |
| 2026-12-08 | 23 more achievements from the scratchpad (31 in all); four hidden; achievement counts are for one game | See §9.3 |
| 2026-12-08 | 12 more achievements (43 in all); Lightweight! and Moonwalker hidden. Hidden ones show their name (only how to get them is hidden), and are listed last in each rarity. Speed Demon no longer given for late deliveries; Thread the Needle measures the gaps between the rocks' outlines | See §9.3 |
| 2026-12-08 | Other pilots: modes (docked, travel, mining, defensive, escape, aggressive), reflexes, fight-or-flee by chance and by ship, radar fog of war at 1.5 screens, full docking (a ship can block the port), any hull leaning cheap, a kill costs reputation, nothing left behind, red pulse for a threat | See §7.7 |
| 2026-12-08 | Other pilots stage 1 built: 20 ships travel between stations and dock; port busy; silver, on the radar within 1.5 screens; damage and reputation as decided. Stations bigger with 16 ports (one with 1, the largest 6). Pilots slower (240 wu/s). Shots flying past can also make a ship change mode | See §7.7, §7.6 |
| 2026-12-08 | Other pilots stages 2 and 3 built: mining (shooting rocks, collecting fragments), the rock-hit reflex, being hit or shot at (alarm and chance), defensive, escape, attack (tentative and fast), red ring, damage bars, homing lock on ships. Rules: pushed out of station crevices; more than 3 ships close, one goes elsewhere; someone already waiting at a station, go elsewhere | See §7.7 |
| 2026-12-08 | Ship-to-ship shots hit harder ("turn up the weapons a little"): 15 damage per cannon shot instead of 10 (PROPOSED number), both ways | See §7.7 |
| 2026-12-08 | Other pilots react after a moment, not instantly ("some kind of delay for reflexes"): 0.4–0.9 s (PROPOSED) from deciding to fight, flee or take cover to doing it | See §7.7 |
| 2026-12-08 | YTS, yeah? only for the first job of the game failing. Rock clusters thinned (some respawned elsewhere, out of sight), then removed the same day: it caused stutters (OPEN, to re-examine). No weapons inside a station's shield. Bloom turned down (0.35 → 0.25, by the user). A pilot sat still for 3 s (not docked, waiting or firing) moves on | See §9.3, §7.1, §7.6, §7.7 |
| 2026-12-08 | Rock count held near 2,500 over long play: the respawn chance rises when there are fewer rocks than the target and falls when there are more (gain 5, PROPOSED; `asteroids.respawnGain`). Stutters fixed: other pilots look up nearby rocks in a shared grid, and the Thread the Needle check runs at 30 Hz | See §7.1, §7.7 |
| 2026-12-08 | Thread the Needle doesn't count if the ship touches anything just before, during, or within 0.5 s (PROPOSED) after the pass ("if there's a collision, then it shouldn't count") | See §9.3 |
| 2026-12-09 | Maximum ammo: 150 cannon rounds, 24 missiles (homing 24 too, PROPOSED). Bigger icons in the Job Centre list. No edge arrows for fragments more than 1½ screens away | See §6.1b, §9.1 |
| 2026-12-09 | Roles (bystander, police, pirate, invader) and sides: any ship-to-ship fight is a battle, with an aggressor, a defender, and any number of sides; pilots near one may join, by role and temperament. Police in the game (one per station, a blue light, flashing in battle); pirates only for testing. IDEA: police formations | See §7.7 |
| 2026-12-09 | Fired on by more than one ship within 2 s, a ship evades (jinks across the fire or ducks behind a rock), then gets back to it. Fleeing ships may also hide behind rocks. Police close together and not under fire form up (line, V, or reversed V) and try to keep it on patrol and in attack | See §7.7 |
| 2026-12-09 | Police decide together (the first one's decision, the rest follow). Team colours in battle: red aggressors, purple friendlies, blue police. Police lights with plenty of bloom; police obviously police when passive (always blue) | See §7.7 |
| 2026-12-10 | Sides shown by corner brackets (the ship stays silver); damage shown by shield and hull pips. Police shields +50%, police always have the rapid-fire cannon, and police go after a pirate attacking a colleague when not firing or evading. Pirates left as they are. The defender's side is green. The homing lock is chevrons moving in. The ring round a ship attacking you is removed | See §7.7 |
| 2026-12-10 | Weapons a further 50% more effective against ships: tried, too brutal, set back to as it was. Bystanders flee when their shield goes. Bigger ship explosions (bits of the ship, a whoomp, by hull size). Side marks only once a ship has fired | See §7.7 |
| 2026-12-10 | Police never go for an innocent bystander. Stray shots don't drag a ship into a battle. With pirates in it, the police side against the pirates (their own side against everyone only in fights without pirates) | See §7.7 |
| 2026-12-10 | Sound: 8-bit at heart, higher fidelity; sparse until combat, where overwhelming is good; volume by distance, loud sounds heard off-screen; variation on every play; no music. Built: the synthesiser, the catalogue (PROPOSED), first-draft sounds, the sound lab | See §3.5, docs/SOUND.md |
| 2026-12-14 | Ship achievements: Cop Killa, Neighbourhood Watch, Gun for Hire, First Blood, Rambo, Dead or Alive, Saddle up... (hidden), Most Wanted, One Man Army (hidden), Hired Muscle, David and Goliath (hidden). Neighbourhood Watch: you hit the pirate attacking a bystander, the pirate's destroyed and the bystander survives, and you weren't hired for that pirate | See §9.3 |
| 2026-12-14 | Stray pirates: rarely, about one every few minutes, so Neighbourhood Watch can happen (numbers PROPOSED: 3–5 min, at most 2, out of sight, roam) | See §7.7 |
| 2026-12-14 | Stray pirates every 1:30–3:30, still at most 2. Rock clusters draw miners (to even the field out). Ships trapped among rocks shoot their way out; police mine to clear their way but don't collect fragments | See §7.7 |
| 2026-12-14 | Saved games: Permadeath (saved only on quitting at a station; wiped on death), Auto-save (every dock), Manual save (SAVE GAME in the station). 5 slots (date, time, ship, station, creds, play time, mode). Dying: back to the last save or to the menu. The whole world is saved. Unlocked achievements carry over; counts towards them are part of the save. Pause while docked | See §10, §11.4 |
| 2026-12-14 | Permadeath: loading the save removes it, so only quitting at a station again keeps the game | See §10 |
| 2026-12-14 | Creds never carry over between games; one life per game, always (escape pods and saves stand in for lives). Saved games: loading tolerant of small changes to the game; one that won't load says so | See §14 (Q-E4, Q-G4), §11.4 |
| 2026-12-19 | An LCD-style font for all the game's text, built from one catalogue of parts; outlines in flight, filled in the menus; icons keep their own look. A font lab to design it and make the font file | See §3.1a, docs/FONT.md |
| 2026-12-19 | The Delta-V font applied to the game: all text but the dev panel; outlines in flight, filled in the station's pictures, the font file in the HTML menus | See §3.1a, docs/FONT.md |
| 2026-12-17 | Cannon damage stays fixed for now; later, maybe scaled with the impact speed (not squared) | Q-W5 |
| 2026-12-17 | No damage depends on the mass of what's hit (ships or cargo): the physics moves things by mass, the damage is the same for every hull (a heavy ship's durability is its hull). Collisions, blasts, the shockwave, cargo knocks | See §5.10 |
| 2026-12-17 | Missiles far more destructive to ships: set damage at the blast's centre, whatever the ship's mass (missile 150, radius 220; homing 100, radius 130) | See §6 |
| 2026-12-17 | YTS only for failing the first job (not once one's been completed; the counts survive saving and loading). SAVE GAME at stations in auto-save games too. Police warn before opening fire (siren bursts): bystanders may back down, pirates may flee and get chased. Bounties ×3. The pirate area's circle goes once you reach it | See §7.7, §8.6, §9.3, §10 |
| 2026-12-13 | Achievements: It was here a second ago! and Catapult hidden; Gaze into the Abyss no longer hidden | See §9.3 |
| 2026-12-13 | Other ships always white (standing rule): police and posse too; sides and roles shown only by marks. The posse tagged like the pirates: green brackets, "POSSE". The Dart: 80 shield, 45 hull | See §7.7, §8.6, §5.11 |
| 2026-12-13 | Bigger hulls, bigger shields: on Classes 3–5, a quarter of the hull strength moved onto the shield (same total) | See §5.11 |
| 2026-12-13 | Pirate jobs: bounties on a single pirate or a gang of up to 5 in an area (they appear just out of sight as you near it, with some bystanders; bounty tags; no time limit; gangs stick together and flee less; killing shot full share, over 50% of the damage half). Posse jobs open once you've destroyed a pirate: a posse of any size waits as you launch; pay for being involved, scaled by posse against pirates. Hunter reputation | See §8.6 |
| 2026-12-13 | A start menu (the game's name, START, SETTINGS) over a random station going about its business, no world sound. Settings (Controls, Sound: volume) the same in the start and pause menus, which share one look; the controls list moved there from the in-flight help | See §10 |
| 2026-12-11 | Job board icons drawn as matching line icons (same size, lined up). Pilots' accuracy: bystanders, then pirates, then police, overlapping. Pilots better at collecting fragments. An incoming ship only blocks a port once its lights would be green. Rapid cannon damage 0.75 (was 0.5) | See §7.7, §6.1 |
| 2026-12-11 | Sound: steeper fall-off with distance (5, was 3; PROPOSED). Jets a touch quieter. A "hrrrruuuurrrmmm" while the station pulls you in; a low rising beep-beep-beep while the docking lights are green for you. Mineral chime softened (no grating); the shield buzz holds its note, drifting a little up or down each hit | See docs/SOUND.md |
| 2026-12-11 | Sound: rocks breaking by size and how hard they're hit, with a crack under the boom. Shield hits (yours, the stations') by how hard: a "zzzzaaaazzzzp" with the electric crackle over it; the shield animations sized to match | See docs/SOUND.md |
| 2026-12-10 | Job board icons line up again. Nothing spawns in sight: docked starts only at stations out of sight, replacements arrive off screen. Lost bystanders and police replaced after a short time (5–12 s, PROPOSED). Damage pips only in combat (PROPOSED; "always" an option). Pirates hunt stragglers unless under direct fire | See §7.7 |
| 2026-12-10 | Sound: big, deep and booming through an arcade machine's speaker (less pew-pew); shields are an electric crackle and sizzle (yours, other ships', the stations'). Built: drive (overdrive) per sound, the arcade-cabinet speaker on the whole mix (PROPOSED), new drafts | See docs/SOUND.md |
| 2026-12-09 | Police lights less bloomy on patrol. Police and pirates gang up on one ship; bystanders more erratic. Brutal combat: a cannon shot does 35 to a ship (was 15, PROPOSED) | See §7.7 |
| 2026-12-09 | Out of a fight: a pause, then more likely the nearest station. Fleeing ships weave erratically | See §7.7 |
| 2026-12-09 | A police ship never targets another police ship | See §7.7 |
| 2026-12-09 | Police in a fight don't leave it while any other police are in it | See §7.7 |
