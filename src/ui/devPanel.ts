// Dev panel: live tuning sliders and presets, for finding the initial settings.

import GUI from 'lil-gui';
import type { Game } from '../sim/game';
import { TUNING_DEFAULTS, tuning } from '../sim/tuning';
import { ACHIEVEMENTS, ACHIEVEMENT_IDS } from '../data/achievements';
import { REP_KINDS } from '../data/reputation';

const STORAGE_KEY = 'asteroids-2000.tuning';

function deepAssign(target: Record<string, unknown>, src: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(src)) {
    if (!(k in target)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) deepAssign(target[k] as Record<string, unknown>, v as Record<string, unknown>);
    else target[k] = v;
  }
}

export class DevPanel {
  gui: GUI;
  private readout = { accelFwd: '', accelRev: '', accelStrafe: '', turnAccel: '' };

  constructor(private game: Game) {
    this.gui = new GUI({ title: 'DEV PANEL  ( ` to hide )' });
    this.gui.hide(); // hidden until ` is pressed
    this.build();
    this.load(false);
    this.refresh();
  }

  toggle(): void {
    this.gui.show(this.gui._hidden);
  }

  get isOpen(): boolean {
    return !this.gui._hidden;
  }

  private refresh = (): void => {
    const s = tuning.ship;
    const D = 180 / Math.PI;
    this.readout.accelFwd = `${Math.round(s.thrustForward / s.mass)} wu/s²`;
    this.readout.accelRev = `${Math.round(s.thrustReverse / s.mass)} wu/s²`;
    this.readout.accelStrafe = `${Math.round(s.thrustStrafe / s.mass)} wu/s²`;
    this.readout.turnAccel = `${Math.round((s.turnTorque / (s.mass * s.inertiaK)) * D)} °/s²`;
  };

  private build(): void {
    const t = tuning;

    const sh = this.gui.addFolder('Ship');
    sh.add(t.ship, 'mass', 2, 60, 0.5).name('Mass').onChange(this.refresh);
    sh.add(t.ship, 'inertiaK', 50, 1000, 10).name('Inertia factor').onChange(this.refresh);
    sh.add(t.ship, 'thrustForward', 0, 15000, 50).name('Thrust forward').onChange(this.refresh);
    sh.add(t.ship, 'thrustReverse', 0, 15000, 50).name('Thrust reverse').onChange(this.refresh);
    sh.add(t.ship, 'thrustStrafe', 0, 15000, 50).name('Thrust strafe').onChange(this.refresh);
    sh.add(t.ship, 'turnTorque', 0, 80000, 250).name('Turn torque').onChange(this.refresh);
    sh.add(this.readout, 'accelFwd').name('→ accel forward').listen().disable();
    sh.add(this.readout, 'accelRev').name('→ accel reverse').listen().disable();
    sh.add(this.readout, 'accelStrafe').name('→ accel strafe').listen().disable();
    sh.add(this.readout, 'turnAccel').name('→ turn accel').listen().disable();

    const g = this.gui.addFolder('Gun').close();
    g.add(t.gun, 'bulletSpeed', 200, 2000, 10).name('Bullet speed');
    g.add(t.gun, 'bulletLife', 0.2, 4, 0.05).name('Bullet life (s)');
    g.add(t.gun, 'maxBullets', 1, 30, 1).name('Max bullets');
    g.add(t.gun, 'inheritShipVelocity').name('Add ship velocity');

    // Weapons: every number in tuning.weapons, one sub-folder per weapon.
    const wf = this.gui.addFolder('Weapons').close();
    wf.add(t.weapons, 'peaPrice', 0, 1000, 5).name('Cannon price');
    for (const [name, cfg] of Object.entries(t.weapons)) {
      if (typeof cfg !== 'object') continue;
      const sub = wf.addFolder(name).close();
      for (const [k, v] of Object.entries(cfg as Record<string, number>)) {
        if (typeof v !== 'number') continue;
        const max = Math.max(10, Math.abs(v) * 4);
        sub.add(cfg as Record<string, number>, k, 0, max, max >= 100 ? 1 : 0.05);
      }
    }

    const a = this.gui.addFolder('Asteroids').close();
    a.add(t.asteroids, 'count', 0, 6000, 25).name('Count');
    a.add(t.asteroids, 'respawnChance', 0, 1, 0.05).name('Respawn chance');
    a.add(t.asteroids, 'respawnGain', 0, 30, 0.5).name('Respawn: steer to count');
    a.add(t.asteroids, 'respawnLarge', 0, 1, 0.05).name('Respawn % large');
    a.add(t.asteroids, 'respawnMedium', 0, 1, 0.05).name('Respawn % medium');
    a.add(t.asteroids, 'radiusLarge', 30, 250, 1).name('Large radius');
    a.add(t.asteroids, 'radiusMedium', 15, 150, 1).name('Medium radius');
    a.add(t.asteroids, 'radiusSmall', 8, 80, 1).name('Small radius');
    a.add(t.asteroids, 'speedLargeMin', 0, 400, 5).name('Large speed min');
    a.add(t.asteroids, 'speedLargeMax', 0, 400, 5).name('Large speed max');
    a.add(t.asteroids, 'speedMediumMin', 0, 400, 5).name('Medium speed min');
    a.add(t.asteroids, 'speedMediumMax', 0, 400, 5).name('Medium speed max');
    a.add(t.asteroids, 'speedSmallMin', 0, 400, 5).name('Small speed min');
    a.add(t.asteroids, 'speedSmallMax', 0, 400, 5).name('Small speed max');
    a.add(t.asteroids, 'splitKick', 0, 300, 5).name('Split kick');
    a.add(t.asteroids, 'hpLarge', 1, 20, 1).name('Hits: large');
    a.add(t.asteroids, 'hpMedium', 1, 20, 1).name('Hits: medium');
    a.add(t.asteroids, 'hpSmall', 1, 20, 1).name('Hits: small');
    a.add(t.gun, 'damage', 0.5, 10, 0.5).name('Cannon damage');
    a.add({ regen: () => this.game.resetWorld() }, 'regen').name('Restart field');

    const fr = this.gui.addFolder('Fragments').close();
    fr.add(t.fragments, 'dropChance', 0, 1, 0.05).name('Drop chance');
    fr.add(t.fragments, 'valueTritium', 0, 200, 1).name('Tritium value');
    fr.add(t.fragments, 'valuePlatinum', 0, 200, 1).name('Platinum value');
    fr.add(t.fragments, 'valueDiamond', 0, 200, 1).name('Diamond value');
    fr.add(t.fragments, 'weightTritium', 0, 10, 0.1).name('Tritium drop weight');
    fr.add(t.fragments, 'weightPlatinum', 0, 10, 0.1).name('Platinum drop weight');
    fr.add(t.fragments, 'weightDiamond', 0, 10, 0.1).name('Diamond drop weight');
    fr.add(t.fragments, 'radius', 4, 40, 1).name('Size');
    fr.add(t.fragments, 'life', 3, 120, 1).name('Lifetime (s)');
    fr.add(t.fragments, 'tractorRange', 0, 5, 0.1).name('Tractor range (ship lengths)');
    fr.add(t.fragments, 'tractorPull', 0, 3000, 50).name('Tractor pull');

    const mi = this.gui.addFolder('Missions').close();
    mi.add(t.missions, 'boardSize', 1, 10, 1).name('Jobs per board');
    mi.add(t.missions, 'payBase', 0, 500, 5).name('Pay: base');
    mi.add(t.missions, 'payPer1000', 0, 100, 1).name('Pay: per 1000 wu');
    mi.add(t.missions, 'timedChance', 0, 1, 0.05).name('Timed chance');
    mi.add(t.missions, 'timeSpeed', 50, 900, 10).name('Time: assumed speed');
    mi.add(t.missions, 'timeSlack', 0, 180, 5).name('Time: extra seconds');
    mi.add(t.missions, 'riskLate', 1, 4, 0.05).name('Pay × late pays less');
    mi.add(t.missions, 'riskFail', 1, 4, 0.05).name('Pay × fails if late');
    mi.add(t.missions, 'riskFine', 1, 4, 0.05).name('Pay × fails + fine');
    mi.add(t.missions, 'latePay', 0, 1, 0.05).name('Late: share of pay');
    mi.add(t.missions, 'fine', 0, 2, 0.05).name('Fine: share of pay');
    mi.add(t.missions, 'smallChance', 0, 1, 0.05).name('Board: small package');
    mi.add(t.missions, 'heavyChance', 0, 1, 0.05).name('Board: heavy package');
    mi.add(t.missions, 'scanChance', 0, 1, 0.05).name('Board: scan');
    mi.add(t.missions, 'volatileChance', 0, 1, 0.05).name('Volatile chance');
    mi.add(t.missions, 'riskVolatile', 1, 4, 0.05).name('Pay × volatile');
    mi.add(t.missions, 'payPerMass', 0, 0.5, 0.01).name('Pay × per unit of mass');
    mi.add(t.missions, 'towTimeFactor', 0.2, 1, 0.05).name('Time: towing speed share');
    mi.add(t.missions, 'grappleTimeFactor', 1, 6, 0.1).name('Time: grapple jobs ×');
    mi.add(t.missions, 'artifactBonusChance', 0, 1, 0.05).name('Artifact recovery bonus chance');
    mi.add(t.missions, 'artifactBonusPay', 1, 5, 0.1).name('Artifact recovery pay ×');
    mi.add(t.missions, 'heavyWarn', 0, 1, 0.01).name('Heavy warning below accel share');
    mi.add(t.missions, 'captureMin', 500, 15000, 100).name('Capture: min distance');
    mi.add(t.missions, 'captureMax', 500, 15000, 100).name('Capture: max distance');
    const pj = mi.addFolder('Pirate jobs (§8.6)').close();
    pj.add(t.missions, 'bountyChance', 0, 1, 0.05).name('Board: bounty');
    pj.add(t.missions, 'posseChance', 0, 1, 0.01).name('Board: posse (once open)');
    pj.add(t.missions, 'singleChance', 0, 1, 0.05).name('Bounty: one pirate chance');
    pj.add(t.missions, 'gangMax', 2, 8, 1).name('Gang: most pirates');
    pj.add(t.missions, 'bountyArea', 200, 4000, 50).name('Area radius (wu)');
    pj.add(t.missions, 'bountyAppear', -1000, 3000, 50).name('Pirates appear: you within this of the edge');
    pj.add(t.missions, 'bountyNear', 0.1, 3, 0.05).name('Pirates fire on bystanders: you within screens');
    pj.add(t.missions, 'bystandersMin', 0, 6, 1).name('Bystanders: min');
    pj.add(t.missions, 'bystandersMax', 0, 6, 1).name('Bystanders: max');
    pj.add(t.missions, 'bountyBase', 0, 500, 5).name('Bounty: base per pirate');
    pj.add(t.missions, 'bountySkillPay', 0, 5, 0.1).name('Bounty: × (1 + this × skill)');
    pj.add(t.missions, 'gangBonus', 0, 1, 0.01).name('Bounty: + per extra in gang');
    pj.add(t.missions, 'bountySkill', 0, 1, 0.01).name('Pirate skill: average');
    pj.add(t.missions, 'bountySkillSpread', 0, 0.5, 0.01).name('Pirate skill: spread');
    pj.add(t.missions, 'pirateRep', 0, 50, 1).name('Hunter rep per pirate');
    pj.add(t.missions, 'posseOpen', 0, 100, 1).name('Posse jobs open at hunter rep');
    pj.add(t.missions, 'posseMin', 1, 8, 1).name('Posse: fewest');
    pj.add(t.missions, 'posseMax', 1, 8, 1).name('Posse: most');
    pj.add(t.missions, 'posseSkillMin', 0, 1, 0.05).name('Posse skill: min');
    pj.add(t.missions, 'posseSkillMax', 0, 1, 0.05).name('Posse skill: max');
    pj.add(t.missions, 'posseCut', 0, 2, 0.05).name('Posse pay: share of bounty');
    pj.add(t.missions, 'posseNear', 0.2, 3, 0.1).name('Posse: involved within screens');

    const pl = this.gui.addFolder('Other pilots').close();
    const tp = t.pilots;
    pl.add(tp, 'count', 0, 80, 1).name('How many');
    pl.add(tp, 'cruise', 100, 900, 10).name('Cruise speed');
    pl.add(tp, 'dockMin', 0, 120, 1).name('Docked: min s');
    pl.add(tp, 'dockMax', 0, 120, 1).name('Docked: max s');
    pl.add(tp, 'respawnMin', 0, 300, 5).name('Replaced after: min s');
    pl.add(tp, 'respawnMax', 0, 300, 5).name('Replaced after: max s');
    pl.add(tp, 'lookAhead', 0.5, 6, 0.1).name('Steering: look ahead s');
    pl.add(tp, 'margin', 0, 300, 5).name('Steering: room to spare');
    pl.add(tp, 'wellBerth', 0, 5000, 100).name('Berth for gravity wells');
    pl.add(tp, 'shotDamage', 0, 50, 1).name('Ship damage per shot damage');
    pl.add(tp, 'weaponShips', 0.5, 3, 0.05).name('Weapons vs ships ×');
    pl.add(tp, 'repPerShip', 0, 500, 5).name('Rep lost for a whole ship');
    pl.add(tp, 'blameTime', 0, 10, 0.5).name('Things you moved count as you: s');
    pl.add(tp, 'radarScreens', 0.5, 4, 0.1).name('On radar within screens');
    pl.add(tp, 'mineHere', 0, 1, 0.05).name('After docking: mine nearby');
    pl.add(tp, 'mineAway', 0, 1, 0.05).name('After docking: mine elsewhere');
    pl.add(tp, 'mineTime', 5, 300, 5).name('Mining: about s');
    pl.add(tp, 'rockReach', 200, 4000, 50).name('Mining: rocks within');
    pl.add(tp, 'fragReach', 0, 3000, 50).name('Mining: fragments within');
    pl.add(tp, 'standoff', 50, 800, 10).name('Mining: keeps off rock');
    pl.add(tp, 'fragDetour', 0, 2000, 50).name('Travelling: fetches fragments within');
    pl.add(tp, 'aimDeg', 1, 30, 1).name('Fires within degrees');
    pl.add(tp, 'fireEvery', 0.1, 2, 0.05).name('Cannon: s between shots');
    pl.add(tp, 'accBystander', 0, 1, 0.05).name('Accuracy: bystanders');
    pl.add(tp, 'accPirate', 0, 1, 0.05).name('Accuracy: pirates');
    pl.add(tp, 'accPolice', 0, 1, 0.05).name('Accuracy: police');
    pl.add(tp, 'accSpread', 0, 0.5, 0.01).name('Accuracy: spread');
    pl.add(tp, 'aimErrWorst', 0, 20, 0.5).name('Aim error at worst: deg');
    pl.add(tp, 'aimErrBest', 0, 10, 0.25).name('Aim error at best: deg');
    pl.add(tp, 'crowdRocks', 0, 20, 1).name('Rock reflex: max rocks near');
    pl.add(tp, 'nearMiss', 0, 400, 10).name('Near miss within');
    pl.add(tp, 'nearMissWeight', 0, 1, 0.05).name('Near miss weight');
    pl.add(tp, 'react', 0, 3, 0.05).name('Response chance rate');
    pl.add(tp, 'alarmFade', 1, 120, 1).name('Alarm fades over s');
    pl.add(tp, 'miningCalm', 0, 1, 0.05).name('Mining: response ×');
    pl.add(tp, 'shipsFight', 0, 1, 0.05).name('Ship vs ship: response ×');
    pl.add(tp, 'standOffAttack', 100, 1500, 25).name('Tentative: distance');
    pl.add(tp, 'strafeSpeed', 0, 400, 10).name('Tentative: strafe speed');
    pl.add(tp, 'runSpeed', 0.5, 3, 0.1).name('Fast attack / escape speed ×');
    pl.add(tp, 'followMax', 500, 10000, 100).name('Stops following beyond');
    pl.add(tp, 'giveUp', 0, 1, 0.01).name('Give-up chance growth /s');
    pl.add(tp, 'escapeDist', 500, 8000, 100).name('Escape: far enough');
    pl.add(tp, 'calmDown', 1, 60, 1).name('Defensive: calm after s');
    pl.add(tp, 'reflexMin', 0, 3, 0.05).name('Reflexes: react after s (min)');
    pl.add(tp, 'reflexMax', 0, 3, 0.05).name('Reflexes: react after s (max)');
    pl.add(tp, 'wedgeTime', 0.2, 10, 0.1).name('Stuck on station: push after s');
    pl.add(tp, 'stillSpeed', 0, 50, 1).name('Sat still: below wu/s');
    pl.add(tp, 'stillTime', 0.5, 30, 0.5).name('Sat still: move on after s');
    pl.add(tp, 'clusterReach', 100, 1500, 25).name('Crowding: within');
    pl.add(tp, 'police', 0, 3, 1).name('Police per station');
    pl.add(tp, 'patrolGap', 100, 3000, 50).name('Police: patrol outside shield');
    pl.add(tp, 'pirates', 0, 20, 1).name('Pirates (testing; new game)');
    pl.add(tp, 'hitMemory', 1, 60, 1).name('Battle: first hit remembered s');
    pl.add(tp, 'battleCalm', 1, 60, 1).name('Battle: you leave it after s');
    pl.add(tp, 'joinNear', 0, 2, 0.05).name('Join from: timid (screens)');
    pl.add(tp, 'joinFar', 0, 2, 0.05).name('Join from: brave (screens)');
    pl.add(tp, 'joinChance', 0, 1, 0.05).name('Bystander joins: chance');
    pl.add(tp, 'joinDefender', 0, 1, 0.05).name('Bystander joins: defender');
    pl.add(tp, 'policeBoth', 0, 1, 0.05).name('Police take on both sides');
    pl.add(tp, 'policeWarn', 0, 10, 0.5).name('Police warning (s)');
    pl.add(tp, 'policeBackDown', 0, 1, 0.05).name('Warned bystander backs down');
    pl.add(tp, 'policeFlee', 0, 1, 0.05).name('Warned pirate flees');
    pl.add(tp, 'warnReact', 0, 5, 0.1).name('Warning: time to decide (s)');
    pl.add(tp, 'gangEvery', 0.25, 10, 0.25).name('Ganging up: look again every s');
    pl.add(tp, 'gangPull', 0, 5000, 100).name('Ganging up: pull per ally (wu)');
    pl.add(tp, 'strayFrom', 0, 3000, 50).name('Pirates: split off from (wu)');
    pl.add(tp, 'strayFull', 0, 4000, 50).name('Pirates: fully split off (wu)');
    pl.add(tp, 'strayPull', 0, 5000, 100).name('Pirates: pull to a straggler (wu)');
    pl.add(tp, 'underFireFor', 0, 5, 0.1).name('Pirates: under fire for (s)');
    pl.add(tp, 'erratic', 0, 1, 0.05).name('Bystanders: switch target chance');
    pl.add(tp, 'pauseMin', 0, 10, 0.25).name('After a fight: pause min s');
    pl.add(tp, 'pauseMax', 0, 10, 0.25).name('After a fight: pause max s');
    pl.add(tp, 'stationAfter', 0, 1, 0.05).name('After a fight: to a station');
    pl.add(tp, 'weaveMin', 0.1, 3, 0.05).name('Fleeing: jink every s (min)');
    pl.add(tp, 'weaveMax', 0.1, 3, 0.05).name('Fleeing: jink every s (max)');
    pl.add(tp, 'weaveAngle', 0, 90, 1).name('Fleeing: weave up to degrees');
    pl.add(tp, 'multiWindow', 0.5, 5, 0.1).name('Evade: fired on by 2+ within s');
    pl.add(tp, 'evadeCalm', 0.5, 5, 0.1).name('Evade: calm after s');
    pl.add(tp, 'coverChance', 0, 1, 0.05).name('Cover: chance');
    pl.add(tp, 'coverReach', 200, 2000, 50).name('Cover: reach (wu)');
    pl.add(tp, 'coverAbandon', 100, 1000, 25).name('Cover: abandon if shooter within');
    pl.add(tp, 'coverCalm', 1, 10, 0.5).name('Cover: calm after s');
    pl.add(tp, 'formReach', 200, 2000, 50).name('Formation: join within (wu)');
    pl.add(tp, 'formQuiet', 0, 10, 0.5).name('Formation: not under fire for s');
    pl.add(tp, 'formSpacing', 80, 400, 10).name('Formation: spacing (wu)');
    pl.add(tp, 'formBreak', 500, 4000, 100).name('Formation: break beyond (wu)');
    pl.add(tp, 'formTurn', 10, 180, 5).name('Formation: turns up to °/s');
    pl.add(tp, 'pirateBreak', 0, 1, 0.05).name('Pirates: may break off below health');
    pl.add(tp, 'pirateBreakRate', 0, 3, 0.05).name('Pirates: break-off chance /s');
    pl.add(tp, 'pirateRout', 0, 1, 0.05).name('Pirates: run when side loses a ship');
    pl.add(tp, 'strayMin', 0, 20, 0.5).name('Stray pirates: every (min) from');
    pl.add(tp, 'strayMax', 0, 20, 0.5).name('Stray pirates: every (min) to (0: none)');
    pl.add(tp, 'strayCap', 0, 10, 1).name('Stray pirates: most at once');
    pl.add(tp, 'roamMin', 5, 600, 5).name('Stray pirates: move on every (s) from');
    pl.add(tp, 'roamMax', 5, 600, 5).name('Stray pirates: move on every (s) to');
    pl.add(tp, 'trapCheck', 1, 30, 1).name('Trapped: look every (s)');
    pl.add(tp, 'trapMove', 0, 2000, 50).name('Trapped: moved less than (wu)');
    pl.add(tp, 'trapRocks', 1, 20, 1).name('Trapped: rocks close by');
    pl.add(tp, 'trapNear', 50, 1000, 25).name('Trapped: close is within (wu)');
    pl.add(tp, 'clearReach', 50, 1500, 25).name('Clearing: until no rock within (wu)');
    pl.add(tp, 'clearMax', 5, 120, 5).name('Clearing: at most (s)');
    pl.add(tp, 'clusterCell', 500, 6000, 250).name('Clusters: cell (wu)');
    pl.add(tp, 'clusterDense', 1, 6, 0.1).name('Clusters: × average density');
    pl.add(tp, 'clusterPull', 0, 1, 0.05).name('Clusters: chance a prospector picks one');
    pl.add(tp, 'gangFlee', 0, 1, 0.05).name('Bounty pirates: flee chances ×');
    pl.add(tp, 'posseLead', -1000, 2000, 50).name('Posse: lead on you (wu)');
    pl.add(tp, 'posseCatchUp', 0, 3, 0.05).name('Posse: catch-up rate');
    pl.add(tp, 'posseFast', 0.5, 3, 0.05).name('Posse: top speed × cruise');
    pl.add(tp, 'skillAccMin', 0, 1, 0.05).name('Skill 0: accuracy');
    pl.add(tp, 'skillAccMax', 0, 1, 0.05).name('Skill 1: accuracy');

    const rp = this.gui.addFolder('Reputation & achievements').close();
    rp.add(t.missions, 'repPerRisk', 0, 0.5, 0.005).name('Rep per risk (creds)');
    rp.add(t.missions, 'repMin', 0, 50, 1).name('Rep for a job: min');
    rp.add(t.missions, 'repMax', 5, 200, 1).name('Rep for a job: max');
    rp.add(t.missions, 'repTimed', 1, 3, 0.05).name('Risk × timed');
    rp.add(t.missions, 'repFail', 0, 1, 0.05).name('Failing loses (share)');
    rp.add(t.missions, 'repOpen', 0, 50, 1).name('Needs none up to rep');
    rp.add(t.missions, 'repNeed', 0, 40, 0.5).name('Needs × (rep − that)');
    rp.add(t.missions, 'repMatch', 1, 10, 0.5).name('Needs: own kind counts ×');
    rp.add(t.missions, 'repEscape', 0, 100, 1).name('Escape pod loses');
    rp.add(t.missions, 'repRock', 0, 10, 0.5).name('Rep per rock');
    for (const k of REP_KINDS) rp.add(this.game.rep.values, k, 0, 1000, 1).name(`Rep now: ${k}`).listen();
    const at = t.achievements;
    rp.add(at, 'oldTimerMin', 1, 300, 1).name('Old Timer: minutes');
    rp.add(at, 'rocketSpeed', 100, 900, 10).name('Rocket Man: speed');
    rp.add(at, 'rocketTime', 0.5, 10, 0.5).name('Rocket Man: seconds');
    rp.add(at, 'demolitionRocks', 2, 30, 1).name('Demolition: rocks');
    rp.add(at, 'demolitionTime', 1, 20, 0.5).name('Demolition: seconds');
    rp.add(at, 'redStrain', 0.1, 1, 0.05).name('Safe Hands: red strain');
    rp.add(at, 'sparkStrain', 0.1, 1, 0.05).name('Trust Me: sparking strain');
    rp.add(at, 'needleSpeed', 0, 500, 10).name('Needle: min speed');
    rp.add(at, 'needleClear', 0, 3, 0.1).name('Needle: no contact for s');
    rp.add(at, 'bigDogCreds', 1000, 50000, 500).name('Big Dog: creds');
    rp.add(at, 'catapultTime', 0.5, 10, 0.5).name('Catapult: seconds');
    // Grant one: pick it, then press grant (it unlocks as if earned, with its pop-up).
    const grant = { pick: ACHIEVEMENT_IDS[0], grant: () => this.game.achievements.unlock(grant.pick) };
    rp.add(grant, 'pick', Object.fromEntries(ACHIEVEMENT_IDS.map((id) => [ACHIEVEMENTS[id].name, id]))).name('Achievement');
    rp.add(grant, 'grant').name('Grant that achievement');
    rp.add({ reset: () => this.game.achievements.devReset() }, 'reset').name('Forget all achievements');
    rp.add({ show: () => this.game.achievements.unlocked.push(...ACHIEVEMENT_IDS) }, 'show').name('Show every pop-up');

    const an = this.gui.addFolder('Scan targets').close();
    an.add(t.anomalies, 'blackholePull', 0, 200, 1).name('Black hole pull @1200');
    an.add(t.anomalies, 'antigravPush', 0, 200, 1).name('Anomaly push @1200');
    an.add(t.anomalies, 'gravityMax', 0, 5000, 50).name('Gravity max (wu/s²)');
    an.add(t.anomalies, 'gravityReach', 500, 10000, 100).name('Gravity reach');
    an.add(t.anomalies, 'coreDamage', 0, 100, 1).name('Black hole core damage');
    an.add(t.anomalies, 'swallowCore', 0, 2, 0.05).name('Swallowed inside (× core)');
    an.add(t.anomalies, 'swallowRock', 0, 1.5, 0.05).name('...+ (× rock radius, med/large)');
    an.add(t.anomalies, 'warnDist', 0, 5000, 50).name('"Detected" warning distance');
    an.add(t.anomalies, 'boltEvery', 0.2, 10, 0.1).name('Rift: bolt every (s)');
    an.add(t.anomalies, 'boltReach', 100, 3000, 50).name('Rift: bolt reach');
    an.add(t.anomalies, 'boltHitChance', 0, 1, 0.05).name('Rift: strike chance');
    an.add(t.anomalies, 'jumpMin', 0, 2000, 10).name('Rift: jump min');
    an.add(t.anomalies, 'jumpMax', 0, 3000, 10).name('Rift: jump max');
    an.add(t.anomalies, 'endTime', 0.2, 5, 0.1).name('Event ending (s)');

    const cg = this.gui.addFolder('Cargo & grapple').close();
    cg.add(t.cargo, 'barGap', 0, 200, 5).name('Bar gap');
    cg.add(t.cargo, 'grabSlack', 0, 200, 5).name('Grab slack');
    cg.add(t.cargo, 'driftMin', 0, 100, 1).name('Capture drift min (wu/s)');
    cg.add(t.cargo, 'driftMax', 0, 100, 1).name('Capture drift max (wu/s)');
    cg.add(t.cargo, 'spinMin', 0, 3, 0.05).name('Capture spin min (rad/s)');
    cg.add(t.cargo, 'spinMax', 0, 3, 0.05).name('Capture spin max (rad/s)');
    cg.add(t.cargo, 'cometSpeed', 0, 600, 10).name('Comet speed (wu/s)');
    cg.add(t.cargo, 'damageThreshold', 0, 200, 5).name('Knock threshold (wu/s)');
    cg.add(t.cargo, 'damageScale', 0, 2, 0.05).name('Knock damage scale');
    cg.add(t.cargo, 'gLimit', 20, 1000, 10).name('Volatile: g limit (wu/s²)');
    cg.add(t.cargo, 'strainRate', 0, 2, 0.01).name('Volatile: strain rate');
    cg.add(t.cargo, 'recoverRate', 0, 2, 0.01).name('Volatile: recovery /s');
    cg.add(t.cargo, 'gSmoothing', 0.01, 1, 0.01).name('Volatile: g smoothing (s)');
    cg.add(t.cargo, 'blastRadius', 20, 600, 10).name('Explosion radius');
    cg.add(t.cargo, 'blastImpulse', 0, 6000, 100).name('Explosion push');
    // Missiles: blast damage to ships (at the centre, whatever their mass) and the blast's size.
    const mw = this.gui.addFolder('Missiles').close();
    for (const [k, n] of [['missile', 'Missile'], ['homing', 'Homing']] as const) {
      mw.add(t.weapons[k], 'shipDamage', 0, 400, 5).name(`${n}: damage to ships`);
      mw.add(t.weapons[k], 'blastRadius', 20, 600, 10).name(`${n}: blast radius`);
    }

    const st = this.gui.addFolder('Station').close();
    st.add(t.station, 'shieldMargin', 0, 300, 5).name('Shield margin');
    st.add(t.station, 'portRoom', 80, 400, 5).name('Room in front of ports');
    st.add(t.station, 'passSpeed', 0, 600, 5).name('Shield pass speed');
    st.add(t.station, 'dockSpeed', 5, 300, 5).name('Dock max speed');
    st.add(t.station, 'captureDist', 40, 400, 10).name('Auto-dock capture range');
    st.add(t.station, 'captureArc', 10, 360, 5).name('Auto-dock nose arc (°)');
    st.add(t.station, 'restoreRate', 0, 200, 1).name('Shield restore /s');
    st.add(t.station, 'undockSpeed', 5, 200, 5).name('Undock push speed');
    st.add(t.station, 'redockDelay', 0, 20, 0.5).name('Redock grace (s)');
    st.add(t.station, 'autoDockMax', 2, 30, 1).name('Pull-in fail-safe (s)');
    st.add(t.station, 'warnTime', 0.5, 10, 0.5).name('Too-fast warning (s ahead)');

    const p = this.gui.addFolder('Physics').close();
    p.add(t.physics, 'speedCap', 200, 2500, 10).name('Speed cap');
    p.add(t.physics, 'spinCap', 60, 720, 10).name('Spin cap °/s');
    p.add(t.physics, 'restitution', 0, 1, 0.05).name('Bounce');
    p.add(t.physics, 'friction', 0, 1, 0.05).name('Contact friction');

    const s = this.gui.addFolder('Shield').close();
    s.add(t.shield, 'threshold', 0, 200, 5).name('Damage threshold (jolt)');
    s.add(t.shield, 'damageScale', 0, 1, 0.01).name('Damage per unit of jolt');
    s.add(t.shield, 'regenDelay', 0, 10, 0.5).name('Regen delay');
    s.add(t.shield, 'regenRate', 0, 100, 1).name('Regen rate');
    s.add(t.shield, 'hitCooldown', 0, 3, 0.05).name('Damage cooldown (s)');
    s.add(t.shield, 'lowAlert', 0, 1, 0.05).name('Yellow alert below');
    s.add(t.hull, 'max', 1, 200, 1).name('Hull strength');
    s.add(t.hull, 'scrapeReach', 0, 60, 1).name('Scrape engine reach');

    const c = this.gui.addFolder('Camera').close();
    c.add(t.camera, 'viewHeight', 400, 3000, 50).name('View height (zoom)');
    c.add(t.camera, 'deadzone', 0.05, 0.9, 0.05).name('Deadzone');
    c.add(t.camera, 'lead', -2, 2, 0.05).name('Look-ahead (− = lag)');
    c.add(t.camera, 'maxLead', 0, 1000, 10).name('Max look-ahead');
    c.add(t.camera, 'smoothing', 0.5, 15, 0.5).name('Smoothing');
    c.add(t.camera, 'shake', 0, 3, 0.1).name('Shake');

    const v = this.gui.addFolder('Visual').close();
    v.add(t.visual, 'persistence', 0, 0.9, 0.05).name('Phosphor trails');
    v.add(t.visual, 'bloom', 0, 2, 0.05).name('Bloom');
    v.add(t.visual, 'grid').name('Grid');
    v.add(t.visual, 'stars').name('Stars');
    v.add(t.visual, 'velocityArrow').name('Velocity arrow');
    v.add(t.visual, 'teamMark', ['ring', 'brackets', 'pip', 'glow']).name('Battle sides shown as');
    v.add(t.visual, 'homingLook', ['box', 'diamond', 'reticle', 'chevrons']).name('Homing lock shown as');
    v.add(t.visual, 'damageLook', ['bars', 'arc', 'pips', 'wear', 'percent']).name('Ship damage shown as');
    v.add(t.visual, 'damageWhen', ['combat', 'always']).name('Ship damage shown when');
    v.add(t.visual, 'exhaust').name('Exhaust particles');
    v.add(t.visual, 'explosionDebris', 0, 4, 0.1).name('Explosion chunks ×');
    v.add(t.visual, 'explosionParticles', 0, 4, 0.1).name('Explosion pixels ×');

    const w = this.gui.addFolder('World').close();
    w.add(t.world, 'size', 5000, 60000, 1000).name('Size (wraps)').onFinishChange(() => this.game.resetWorld());

    const pr = this.gui.addFolder('Presets').close();
    pr.add({ save: () => localStorage.setItem(STORAGE_KEY, JSON.stringify(tuning)) }, 'save').name('Save settings (browser)');
    pr.add({ load: () => this.load(true) }, 'load').name('Load saved settings');
    pr.add({ reset: () => this.apply(structuredClone(TUNING_DEFAULTS)) }, 'reset').name('Reset to defaults');
    pr.add({ copy: () => this.copy() }, 'copy').name('Copy settings JSON');
  }

  private apply(data: object): void {
    deepAssign(tuning as unknown as Record<string, unknown>, data as Record<string, unknown>);
    this.refresh();
    this.gui.controllersRecursive().forEach((c) => c.updateDisplay());
  }

  private load(explicit: boolean): void {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      if (explicit) alert('No saved settings yet.');
      return;
    }
    try {
      this.apply(JSON.parse(raw));
    } catch {
      if (explicit) alert('Saved settings could not be read.');
    }
  }

  private copy(): void {
    const json = JSON.stringify(tuning, null, 2);
    navigator.clipboard?.writeText(json).catch(() => undefined);
    console.log(json);
  }
}
