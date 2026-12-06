// Things to scan for scan jobs (DESIGN §8.4). Names, scan times, pay, looks, how they end and the warnings are placeholders.

export type ScanKind = 'artifact' | 'blackhole' | 'antigrav' | 'rift';

export interface ScanDef {
  name: string;
  /** Seconds of steady scanning to complete. */
  scanTime: number;
  /** Pay multiplier: the more dangerous, the more it pays. */
  payFactor: number;
  /** How often it comes up on a board, against the others (1: as often as most). */
  weight: number;
  /** Size of its visible body (wu): scan range is measured to its edge. */
  radius: number;
  /** What it does to things nearby (for the board). */
  effect: string;
  /** What it does when a timed scan's time runs out (the event is over): "OR IT COLLAPSES", "THE BLACK HOLE COLLAPSED". */
  ends: string;
  ended: string;
  /** Said when the ship first comes near it ('' for none): "GRAVITY WELL DETECTED". */
  nearby: string;
}

export const SCANS: Record<ScanKind, ScanDef> = {
  artifact: { name: 'STRANGE ARTIFACT', scanTime: 5, payFactor: 1.2, weight: 1, radius: 24, effect: '', ends: 'VANISHES', ended: 'VANISHED', nearby: '' },
  blackhole: { name: 'BLACK HOLE', scanTime: 5, payFactor: 5, weight: 0.3, radius: 60, effect: 'HIGH GRAVITY', ends: 'COLLAPSES', ended: 'COLLAPSED', nearby: 'GRAVITY WELL DETECTED' },
  antigrav: { name: 'ANOMALY', scanTime: 5, payFactor: 1.6, weight: 1, radius: 40, effect: 'PUSHES AWAY', ends: 'FADES', ended: 'FADED', nearby: 'REPULSION FIELD DETECTED' },
  rift: { name: 'SPACE RIFT', scanTime: 5, payFactor: 1.8, weight: 1, radius: 50, effect: 'LIGHTNING, JUMPS YOU', ends: 'CLOSES', ended: 'CLOSED', nearby: 'RIFT LIGHTNING DETECTED' },
};

export const SCAN_KINDS = Object.keys(SCANS) as ScanKind[];
