# Sound — *Delta-V*

The sound design and the catalogue of every sound the game might make. The design decisions are in DESIGN.md §3.5.
Everything marked **PROPOSED** is my suggestion, waiting for your call.

## The brief [DECIDED, from you, 2026-12-10]

- **8-bit at heart, but higher fidelity.** The game's look is retro vector and pixel; the sound matches it, with
  square waves, stepped noise and arpeggios, but fuller: layered, filtered, in stereo, with a little space around it.
- **Sparse, until it gets busy.** Quiet flying is quiet: engines, the odd knock. In a battle it piles up, and
  overwhelming is good.
- **By distance.** A sound out in the world is quieter the further it is from you. Loud ones (sirens, explosions)
  carry off the screen, so you hear what's going on just out of sight.
- **Variation.** Collisions, explosions, shield hits and scrapes shouldn't repeat exactly: every play is a little different.
- **Lightweight.** No sound files. Every sound is made live from a handful of numbers.
- **No music.**
- **Big, deep and booming, on an arcade machine's speaker [DECIDED, from you, 2026-12-10]:** less pew-pew. Weapons and
  the world should thump and boom, through a boxy, slightly overdriven cabinet speaker.
- **No "Mario" beeps [DECIDED, from you, 2026-12-10]:** the beeps and jingles (scan complete, can't fire, all the jobs
  and money) are in line with the rest: lower (an octave or two down), filtered and driven, with a sine body under
  them and slower intervals, not bright quick arpeggios.
- **Shield collisions last, then fall away [DECIDED, from you, 2026-12-10]:** the crackle and sizzle run on for about
  2 s, with a sizzling tail that sweeps down and dies away. The low thump stays short.
- **Shields are electric [DECIDED, from you, 2026-12-10]:** an electric crackle and sizzle. This covers your shield's
  hits, going down and coming back, other ships' shields, and the stations' shields.

## How it works

**The synthesiser** (`src/audio/synth.ts`) runs on the browser's own audio (Web Audio); there are no libraries and no
sound files. A sound is one or more **layers**. Each layer has:

- a **wave**: sine, triangle, square, pulse (a thin square), saw, 8-bit noise (pitched: lower is rougher), hiss
  (smooth noise) or rumble (deep noise);
- a **pitch** that can sweep from one value to another;
- a **volume envelope**: it rises, holds, then dies away;
- optionally:
  - a **filter**, which can sweep;
  - **pitch and volume wobble** (a square pitch wobble makes a two-tone siren);
  - an **arpeggio**;
  - a **bit-crusher**;
  - **repeats** (beep-beep-beep).

The whole sound can have:

- **variation**: how far each play can stray in pitch, length and volume;
- **size**: how a bigger thing (a bigger rock, a heavier hull, a harder knock) changes the pitch, length and volume;
- an **echo**;
- a share of a shared **space** reverb;
- **drive**: overdrive, for thicker and grittier sound. It comes before the volume, so it shapes the sound the same
  however loud or far away it is.

The sound vocabulary so far:

- **Booms:** a sine thump falling to below 30 Hz, deep rumble, rough 8-bit noise, a crack on top, a crackle tail,
  and drive.
- **Electric:** high stepped noise chopped by fast square wobbles at odd rates, so it crackles irregularly;
  bandpassed hiss for the sizzle; a low saw with a fast square pitch wobble for the buzz and arcing; a low thump
  underneath so it's still big.

**The engine** (`src/audio/sfx.ts`, `src/audio/gameSounds.ts`) places each sound:

- **Volume by distance:** a sound out in the world is at full volume within 0.15 of a screen height, then fades
  steeply and is silent beyond its range. It also gets duller with distance, losing its top end.
  - The fade is (1 − how far out it is towards its range)^falloff, with falloff 3 **[PROPOSED]**, so at half its range a
    sound is at an eighth of its volume. You asked for it steeper on 2026-12-10; it was 1.6 before.
  - FALLOFF in the lab and "Distance falloff" in the dev panel set it, kept in the browser.
- **Panning:** it pans left or right by where it is.
- **Your own sounds:** those of your ship, the alarms and the menus are always centred and full.
- **Loops:** engines, beams, scraping, alarms and sirens follow what's going on each frame. Thrust gets louder with
  the throttle.
  - A loop rises quickly, but dies away over its own fade-out time ("fade out s" in the lab) as its level drops or it
    stops. You asked for this on 2026-12-10: the engines wind down rather than cutting out.
  - The engines take 0.6 s, the jets 0.35 s, the tractor beam 0.3 s and the siren 0.6 s.
  - The manoeuvring jets are quieter: under half their first volume. The tractor beam rises in pitch as it pulls. The volatile-cargo alarm climbs with the strain.
- **The arcade cabinet [PROPOSED]:** the whole mix goes through an imitation of an arcade cabinet's speaker:
  - a boomy low end at about 95 Hz (the box's resonance);
  - a little boxiness and grit in the mids;
  - the top end rolled off;
  - gentle overdrive.

  It's on by default. You can switch it off in the dev panel's Sound section or with the lab's CABINET box (kept in
  the browser).
- **A safety limiter** on the whole mix. It only catches peaks above −3 dB.
  - It used to compress everything above −12 dB. The browser then adds make-up gain, which lifted every quiet sound
    and flattened the mix, so distance and dynamics were lost. I fixed it on 2026-12-10, while getting the reel's
    sound right.
- **The constant layers are kept low [PROPOSED]**, so action stands out against them: the engines, the jets and the
  siren. On the reel's battle shot the engines alone averaged −11.5 dB, louder than the fight, so they're now at under
  half that, the jets at half and the siren at three-quarters.
- **No overload:** there's a cap on how many of one sound play at once (the oldest gives way). A limiter on the
  whole mix keeps a battle loud without breaking up.

**Where the sounds live:** `src/audio/sounds.json` holds each event's candidate sounds and which one the game uses.
`src/audio/catalogue.ts` holds the list of events below, with their ranges. An event with no sound chosen is silent.

**Volume:**

- **M** mutes and unmutes. **[PROPOSED]**
- The dev panel (`` ` ``) has a Sound section with the volume (kept in the browser) and a button to open the lab.
- **The highlights reel has sound.** It's rendered offline as each shot is recorded (docs/HIGHLIGHTS-REEL.md).
- **Docked, the world goes quiet [DECIDED, from you, 2026-12-10]:** inside the station there's nothing from out in
  the world (rocks, gunfire, explosions, sirens, events), only your own sounds and the station's.

## The sound lab

To open it, run the dev server (`npm run dev`) and go to **http://localhost:5173/sound-lab.html**, or use the dev
panel's **Sound** section. The lab is for development only and isn't in the live build.

- **Left:** every event, grouped. Each shows how many candidates it has and which is chosen (★), or "no sound".
  Events in grey italics aren't hooked into the game yet.
- **Middle:** the event's candidates, each with its waveform.
  - **▶** plays it (SPACE plays the selected one). **×5** plays it five times, so you can hear the variation.
  - **★** chooses it for the game.
  - **⧉** duplicates it, **✕** deletes it.
  - New ones come from **+ blank**, **+ mutate** (a random variation on the selected one) or **+ copy from...**
    (any sound in the lab).
  - Loops have **▶ hold**, with level and pitch sliders to stand in for the game.
- **Right:** the editor for the selected candidate, covering every number above. It plays on every change. There's
  also **▶ solo** for one layer, and the sound as text, to copy or paste.
- **Top:**
  - **SIZE k**, **DISTANCE** and **SIDE** play the sound as the game would: a big rock, a fight across the screen.
  - **CABINET** switches the arcade speaker on or off.
  - **BATTLE TEST** plays 8 seconds of a busy fight with the chosen sounds: gunfire from four ships, hits, rocks,
    missiles, two ships blowing up and a siren.
  - **SAVE TO GAME** writes everything to `sounds.json`. The game, if it's open, reloads with it.

## The catalogue **[PROPOSED]**

Every event I could find in the game, as it stands:

- 76 events, 63 of them with draft sounds: 142 candidates in all.
- After your note on 2026-12-10, the weapons, hits, explosions and your ship have new deep, booming, driven drafts,
  and the shields have electric ones.
- The beeps and jingles were taken lower on 2026-12-10: scan complete, can't fire, all the jobs and money, and the
  achievement. Heavy thud got heavier.
- These new drafts come first and are chosen; the first, lighter drafts are kept further down to compare.
- 70 events are hooked into the game.

"Heard" is the range in screen heights. Beyond it, the sound is silent. "yours" means it isn't placed: it's your
ship's, an alarm, or the interface. This table is generated from `src/audio/catalogue.ts` and `sounds.json`.

### Your ship

| Event | Id | When | Heard | Drafts |
|---|---|---|---|---|
| Main engines | `ship.thrust` | While the main engines fire; louder with more thrust (loop) | yours | Deep burn, Rumble, 8-bit engine, Jet roar |
| Manoeuvring jets | `ship.jets` | While the side jets fire (turning, strafing) (loop) | yours | Low hiss, Puff hiss, Psst |
| Engine or hardpoint destroyed | `ship.partLost` | A part is knocked off (shield out) | yours | Snap and sputter, Crack and sputter |
| Your ship destroyed | `ship.destroyed` | Your ship blows up (size: hull size) | yours | Huge boom, Whoomp (close) |
| Escape pod launched | `ship.pod` | The pod fires clear of the wreck | yours | Heavy eject, Eject |
| Waking up docked | `ship.wake` | Fading back in at a station after the escape | yours | — |
| Game over | `ship.gameOver` | Destroyed with no escape pod | yours | — |

### Weapons

| Event | Id | When | Heard | Drafts |
|---|---|---|---|---|
| Cannon shot | `weapon.cannon` | A cannon fires (yours or another ship's) | 1.4 screens | Thoom, Arcade blaster, Classic zap, Thump-pew, Laser chirp |
| Rapid cannon shot | `weapon.rapid` | Each rapid-cannon round (they come fast: variation matters) | 1.4 screens | Thud gun, Chain gun, Tick, Chug, Needle |
| Missile launch | `weapon.missile` | A missile leaves the launcher | 2.5 screens | Heavy launch, Whoosh, Retro rocket |
| Homing missile launch | `weapon.homing` | A homing missile leaves the launcher | 2.5 screens | Heavy launch and lock, Whoosh and lock tone, Whoosh |
| Missile fizzles out | `weapon.missileOut` | A missile runs out of fuel without hitting anything | 0.8 screens | Sputter |
| Shockwave pulse | `weapon.shockwave` | Each wave while the shockwave is held | 1.4 screens | Deep pulse, Pulse, Wub |
| Shockwave drained | `weapon.drained` | The shockwave runs dry and locks out | yours | — |
| Tractor beam | `weapon.tractor` | While the beam is on; changes when it has hold of something (loop) | yours | Hum, Warble beam |
| Scanner | `weapon.scanner` | While the scanner is on (loop) | yours | Sweep |
| Scan countdown | `weapon.scanCount` | Each second of the scan countdown (5, 4, 3...) (size: seconds left) | yours | Beep |
| Scan complete | `weapon.scanDone` | The scan finishes | yours | Low confirm, Done |
| Homing lock | `weapon.lock` | The homing launcher locks on, or LEFT SHIFT switches target | yours | Lock |
| Weapon selected | `weapon.select` | TAB to the next hardpoint | yours | Click |
| Can't fire | `weapon.denied` | No ammo, nothing fitted, no target, weapons offline in the shield, recharging | yours | Low buzz, Dud |

### Hits and collisions

| Event | Id | When | Heard | Drafts |
|---|---|---|---|---|
| Shot hits a rock | `hit.rock` | A shot chips a rock without breaking it | 1.4 screens | Clonk, Tink, Chip |
| Shot hits a ship | `hit.ship` | A shot hits another ship | 1.4 screens | Shield crackle, Armour hit, Shield zap, Clang |
| Your shield hit | `hit.shield` | You take damage and the shield soaks it (size: damage) | yours | Sizzle crackle, Arc zap, Shield thump, Fizz, Electric |
| Your hull hit | `hit.hull` | Damage gets through to the hull (size: damage) | yours | Hull crunch, Crunch, Metal thud |
| Your shield gone | `hit.shieldDown` | The shield is knocked out | yours | Short circuit, Power down |
| Your shield back | `hit.shieldUp` | The shield has fully recharged after being out | yours | Charge-up hum, Power up |
| You hit something | `bump` | Your ship hits a rock, a ship, cargo or a station (size: how hard) | yours | Heavy thud, Thud, Clonk |
| Scraping | `scrape` | While your ship grinds along something (loop) | yours | Heavy grind, Grind, Screech |
| Rocks knocking | `knock` | Rocks (and other ships) hitting each other (size: how hard) | 1.4 screens | Rock knock, Thock |
| Station shield struck | `shield.station` | Something bounces off a station's shield, or a shot is stopped by it (size: how hard) | 2.5 screens | Station shield crackle, Shield boom, Bwong |
| Through the station shield | `shield.pass` | You pass slowly in through a station's shield | yours | Through the field, Shimmer |

### Explosions

| Event | Id | When | Heard | Drafts |
|---|---|---|---|---|
| Rock destroyed | `boom.rock` | A rock breaks up (size: rock size) | 2.5 screens | Rock boom, Arcade explosion, Crunch, 8-bit pop, Gravel |
| Mineral shot to bits | `boom.fragment` | A mineral fragment is destroyed | 1.4 screens | Crystal crunch, Shatter |
| Missile blast | `boom.missile` | A missile (or volatile cargo) goes off (size: blast size) | 4 screens | Big blast, Blast, 8-bit blast |
| Ship destroyed | `boom.ship` | Another pilot's ship blows up (size: hull size) | 4 screens | Big boom, Arcade big bang, Whoomp, Big 8-bit, Deep boom and debris |

### Other ships

| Event | Id | When | Heard | Drafts |
|---|---|---|---|---|
| Other ships' engines | `npc.engines` | Ships flying close by (loop; not hooked in yet) | 0.8 screens | — |
| Police siren | `npc.siren` | While police are fighting (loop) | 4 screens | Wail, Nee-naw, Yelp |
| Under attack | `npc.underAttack` | A ship opens fire on you | yours | Alert |
| Ship docks or leaves | `npc.dock` | Another ship docks at a station, or undocks (not hooked in yet) | 1.4 screens | — |

### Station

| Event | Id | When | Heard | Drafts |
|---|---|---|---|---|
| Station takes control | `dock.capture` | The station locks on and starts flying you in | yours | Lock-on |
| Drawn in | `dock.pull` | While the station draws you in to the port (loop) | yours | — |
| Docked | `dock.clamp` | Latched to the port | yours | Heavy clamp, Clamp, Hiss and clunk |
| Undocked | `dock.undock` | Released from the port | yours | Release |
| Port busy | `dock.busy` | The port you're at is in use | yours | — |

### Jobs and money

| Event | Id | When | Heard | Drafts |
|---|---|---|---|---|
| Mineral collected | `money.mineral` | You pick up a fragment (+creds) (size: mineral (1 tritium, 2 platinum, 3 diamond)) | yours | Low chime, Coin, Sparkle, Chime |
| Job paid | `money.paid` | A job is delivered and paid | yours | Deep payout, Cash fanfare, Ka-ching, Level up |
| Job taken | `job.taken` | You take a job at the Job Centre | yours | Low accept, Accept |
| Drop made | `job.stop` | A stop on a multi-drop job | yours | Drop |
| Job failed | `job.failed` | A job is failed, lost or abandoned | yours | Low wah-wah, Wah-wah |
| Bonus offered | `job.bonus` | A scanned artifact turns out to be worth recovering | yours | Bonus |
| Grapple attached | `grapple.on` | Cargo locks on to the grapple | yours | Heavy clunk, Clunk |
| Grapple released | `grapple.off` | You let go of the cargo | yours | Release |
| Cargo damaged | `cargo.hit` | Job cargo takes a knock | yours | Cargo knock |
| Cargo destroyed | `cargo.lost` | Job cargo breaks up (not volatile: that's a blast) | 1.4 screens | Break-up |
| Achievement | `achievement` | An achievement unlocks | yours | Low fanfare, Fanfare |

### Space events

| Event | Id | When | Heard | Drafts |
|---|---|---|---|---|
| Black hole | `blackhole.hum` | Near a black hole (loop) | 4 screens | Drone, Abyss |
| Rift | `rift.hum` | Near a rift (loop) | 2.5 screens | — |
| Rift lightning | `rift.bolt` | A rift throws a bolt (not hooked in yet) | 2.5 screens | — |
| Rift jump | `rift.jump` | A rift jumps your ship | yours | Zap-jump |
| Event ends | `event.end` | A black hole collapses, a rift closes... (not hooked in yet) | 4 screens | — |
| Coming near an event | `event.near` | The warning as you come near one | yours | — |

### Warnings

| Event | Id | When | Heard | Drafts |
|---|---|---|---|---|
| Shield low | `warn.shieldLow` | While the shield is low (yellow alert) (loop) | yours | Soft pulse, Low hum |
| Shield out | `warn.shieldOut` | While the shield is out (red alert) (loop) | yours | Klaxon, Alarm beep |
| Approach slowly | `warn.approach` | Heading for a station's shield too fast to get through (loop) | yours | Fast beeps, Warble |
| Volatile cargo straining | `warn.volatile` | While volatile cargo is straining; faster as it nears critical (loop) | yours | Geiger |
| Job running out of time | `warn.timer` | Each of a job's last 10 seconds (size: seconds left; not hooked in yet) | yours | — |
| Message | `warn.message` | A message grows across the screen (by tone: warning, good, info) (size: 1 warning, 2 good, 3 info; not hooked in yet) | yours | — |

### Interface

| Event | Id | When | Heard | Drafts |
|---|---|---|---|---|
| Selection moves | `ui.move` | Up and down a menu | yours | Blip, Tick |
| Choose | `ui.choose` | Choosing a menu item, opening a section | yours | Bleep up, Rise |
| Back | `ui.back` | Out of a section, closing a menu | yours | Bleep down, Fall |
| Can't do that | `ui.denied` | Not enough creds, not allowed | yours | Buzz, Double low |
| Bought | `ui.buy` | Buying ammo, weapons, a hull, a repair | yours | Ka-chunk |
| Fitted | `ui.fit` | Fitting an item to a hardpoint | yours | Clunk |
| Pause | `ui.pause` | The game pauses | yours | Down |
| Resume | `ui.resume` | The game carries on | yours | Up |

## Open questions

- Which events matter most, and which to pick up first.
- The ranges, especially how far explosions, sirens and gunfire carry.
- How loud each group is against the others: interface against weapons against explosions.
- Whether to keep the mute key and the dev-panel volume, and whether the volume belongs in the pause menu.
- Events not hooked in yet:
  - other ships' engines;
  - ships docking and undocking;
  - rift lightning;
  - an event ending;
  - the job-timer countdown;
  - the message blips.
- Sounds for the events that have none yet:
  - waking up docked;
  - game over;
  - the shockwave draining;
  - the Drawn in loop while the station pulls you in;
  - port busy;
  - the rift's hum;
  - coming near an event.
