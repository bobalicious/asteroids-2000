// Dev build only: the job window (J). Build any kind of job to order and take it straight away, to test each one.

import GUI, { type Controller } from 'lil-gui';
import { add, fromAngle } from '../core/vec';
import { CAPTURE_KINDS, CARGO, type CargoType } from '../data/cargo';
import { SCAN_KINDS, SCANS, type ScanKind } from '../data/anomalies';
import type { WeaponKind } from '../data/weapons';
import type { Game } from '../sim/game';
import type { Expiry, JobKind } from '../sim/missions';

type Type = 'DELIVERY' | 'HEAVY HAUL' | 'CAPTURE' | 'SCAN' | 'BOUNTY' | 'POSSE';

const EXPIRY: Record<string, Expiry> = {
  'Late: pays less': 'late',
  'Job fails': 'fail',
  'Fails + fine': 'fine',
  'Object lost (captures)': 'lost',
};

export class DevJobs {
  gui: GUI;
  private o = {
    type: 'CAPTURE' as Type,
    capture: CAPTURE_KINDS[0] as CargoType,
    scan: SCAN_KINDS[0] as ScanKind,
    to: '',
    pickupDist: 2500,
    timed: false,
    limit: 90,
    expiry: 'Job fails',
    volatile: false,
    pirates: 1,
    posse: 2,
    fitKit: true,
    start: () => this.start(),
    drop: () => this.game.missions.devDrop(),
  };

  constructor(private game: Game) {
    this.o.to = game.stations[1]?.name ?? game.stations[0].name;
    this.gui = new GUI({ title: 'START A JOB  ( J to hide )' });
    this.gui.domElement.style.left = '16px';
    this.gui.domElement.style.right = 'auto';
    this.gui.hide();
    const g = this.gui;
    const o = this.o;
    g.add(o, 'type', ['DELIVERY', 'HEAVY HAUL', 'CAPTURE', 'SCAN', 'BOUNTY', 'POSSE']).name('Type').onChange(() => this.sync());
    const names = (ks: readonly string[], from: Record<string, { name: string }>) => Object.fromEntries(ks.map((k) => [from[k].name, k]));
    this.captureCtl = g.add(o, 'capture', names(CAPTURE_KINDS, CARGO)).name('Object to capture');
    this.scanCtl = g.add(o, 'scan', names(SCAN_KINDS, SCANS)).name('Thing to scan');
    this.pickupCtl = g.add(o, 'pickupDist', 300, 12000, 100).name('Out ahead of you (wu)');
    this.piratesCtl = g.add(o, 'pirates', 1, 8, 1).name('Pirates');
    this.posseCtl = g.add(o, 'posse', 1, 8, 1).name('Posse ships');
    this.toCtl = g.add(o, 'to', game.stations.map((s) => s.name)).name('Deliver to');
    const t = (this.timeFolder = g.addFolder('Time limit'));
    t.add(o, 'timed').name('Time limit').onChange(() => this.sync());
    this.limitCtl = t.add(o, 'limit', 10, 900, 5).name('Seconds');
    this.expiryCtl = t.add(o, 'expiry', Object.keys(EXPIRY)).name('If out of time');
    this.volatileCtl = g.add(o, 'volatile').name('Volatile');
    g.add(o, 'fitKit').name('Fit tractor / scanner if needed');
    g.add(o, 'start').name('▶ START JOB (replaces any held job)');
    g.add(o, 'drop').name('Drop the held job (no fine)');
    this.sync();
  }

  private captureCtl!: Controller;
  private piratesCtl!: Controller;
  private posseCtl!: Controller;
  private toCtl!: Controller;
  private timeFolder!: GUI;
  private scanCtl!: Controller;
  private pickupCtl!: Controller;
  private limitCtl!: Controller;
  private expiryCtl!: Controller;
  private volatileCtl!: Controller;

  toggle(): void {
    this.gui.show(this.gui._hidden);
  }

  /** Show only the options that apply to the type chosen. */
  private sync(): void {
    const o = this.o;
    this.captureCtl.show(o.type === 'CAPTURE');
    this.scanCtl.show(o.type === 'SCAN');
    const pirate = o.type === 'BOUNTY' || o.type === 'POSSE';
    this.pickupCtl.show(o.type === 'CAPTURE' || o.type === 'SCAN' || pirate);
    this.piratesCtl.show(pirate);
    this.posseCtl.show(o.type === 'POSSE');
    this.toCtl.show(!pirate);
    this.timeFolder.show(!pirate);
    this.limitCtl.enable(o.timed);
    this.expiryCtl.enable(o.timed);
    // A scan has no cargo to be volatile; late pay means nothing to a scan (the event ends); only captures have an object to lose.
    this.volatileCtl.show(o.type !== 'SCAN' && !pirate);
    const allowed = Object.keys(EXPIRY).filter((k) => !(o.type === 'SCAN' && EXPIRY[k] === 'late') && !(o.type !== 'CAPTURE' && EXPIRY[k] === 'lost'));
    if (!allowed.includes(o.expiry)) o.expiry = allowed[0];
    this.expiryCtl = this.expiryCtl.options(allowed).name('If out of time').enable(o.timed);
  }

  private start(): void {
    const g = this.game;
    const o = this.o;
    if (o.type === 'BOUNTY' || o.type === 'POSSE') {
      // (The area's middle out ahead of you: further than the pirates appear from, or they'd be in sight.)
      const at = add(g.ship.pos, fromAngle(g.ship.angle, o.pickupDist));
      g.space.wrap(at);
      g.missions.devPirates(o.type === 'BOUNTY' ? 'bounty' : 'posse', o.pirates, o.posse, at);
      return;
    }
    const kind: JobKind = o.type === 'SCAN' ? 'scan' : o.type === 'CAPTURE' ? 'capture' : 'deliver';
    const cargo: CargoType = o.type === 'SCAN' ? 'data' : o.type === 'CAPTURE' ? o.capture : o.type === 'HEAVY HAUL' ? 'heavy' : 'small';
    const pickup = kind === 'deliver' ? undefined : add(g.ship.pos, fromAngle(g.ship.angle, o.pickupDist));
    if (pickup) g.space.wrap(pickup);
    if (o.fitKit) this.fit(kind === 'capture' ? 'tractor' : kind === 'scan' ? 'scanner' : undefined);
    g.missions.devStart({
      kind,
      cargo,
      scan: kind === 'scan' ? o.scan : undefined,
      to: g.stations.find((s) => s.name === o.to) ?? g.stations[0],
      pickup,
      time: o.timed ? { limit: o.limit, onExpire: EXPIRY[o.expiry] } : undefined,
      volatile: o.volatile && kind !== 'scan',
    });
  }

  /** Make sure `kind` is fitted: from storage if you have one, otherwise a new one; on the last hardpoint. */
  private fit(kind: WeaponKind | undefined): void {
    const lo = this.game.loadout;
    if (!kind || lo.active().some((hp) => lo.kindOn(hp) === kind)) return;
    const it = lo.stored().find((x) => x.kind === kind) ?? lo.add(kind);
    lo.fit(lo.fitted.length - 1, it.id);
    this.game.ship.hardpointAlive[lo.fitted.length - 1] = true;
  }
}
