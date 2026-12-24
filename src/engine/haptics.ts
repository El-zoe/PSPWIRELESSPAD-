export type HapticKind = 'face' | 'dpad' | 'shoulder' | 'system' | 'analog-engage' | 'release';

export class HapticsService {
  private enabled = true;
  private baseDurationMs = 14;
  private lastPulseAt = 0;

  readonly isSupported: boolean;

  constructor() {
    this.isSupported =
      typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }

  configure(enabled: boolean, durationMs: number): void {
    this.enabled = enabled;
    this.baseDurationMs = Math.min(35, Math.max(6, Math.round(durationMs)));
  }

  trigger(kind: HapticKind): void {
    if (!this.enabled || !this.isSupported) return;

    const now = performance.now();
    // Guard against overwhelming vibration motors during rapid slide transitions
    if (now - this.lastPulseAt < 18 && kind !== 'shoulder') return;
    this.lastPulseAt = now;

    let duration = this.baseDurationMs;
    switch (kind) {
      case 'face':
        duration = this.baseDurationMs;
        break;
      case 'dpad':
        duration = Math.max(6, Math.round(this.baseDurationMs * 0.78));
        break;
      case 'shoulder':
        duration = Math.min(35, Math.round(this.baseDurationMs * 1.25));
        break;
      case 'system':
        duration = Math.max(8, Math.round(this.baseDurationMs * 0.85));
        break;
      case 'analog-engage':
        duration = Math.max(5, Math.round(this.baseDurationMs * 0.55));
        break;
      case 'release':
        // Very subtle or skip release vibration on most Android motors to keep presses crisp
        return;
    }

    try {
      navigator.vibrate(duration);
    } catch {
      // Some browsers restrict vibrate before user gesture; fail silently
    }
  }
}
