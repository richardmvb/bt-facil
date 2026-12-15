import { inject, Injectable } from '@angular/core';
import { ANALYTICS } from './ports/analytics.port';
import { APP_CONFIG } from './ports/app-config.port';
import { LOCAL_STORE } from './ports/key-value-store.port';
import { SavedTournaments } from './saved-tournaments';
import { StorageService } from './storage.service';

/** `cards` is the new first screen (docs/start-screen-ab-plan.md); `classic` is today's step 1. */
export type SetupFlowKind = 'cards' | 'classic';
/** Whether the device had no tournament when it first reached setup. Decided once, never recomputed. */
export type SetupCohort = 'new' | 'returning';

const FLOW_KEY = 'setpoint.setup.flow';
const COHORT_KEY = 'setpoint.setup.cohort';

/**
 * Which first screen of the setup this device uses, and which cohort it belongs to, for the comparison of the two.
 * The cohort is stored the first time it is asked (even with `setupCardsEnabled` off, to collect a baseline under the
 * same definition) because once a new device adds players it would look like a returning one. The flow is `classic`
 * whenever the flag is off, and then nothing about it is stored: turning the flag off is the kill switch.
 */
@Injectable({ providedIn: 'root' })
export class SetupFlow {
  private readonly local = inject(LOCAL_STORE);
  private readonly analytics = inject(ANALYTICS);
  private readonly storage = inject(StorageService);
  private readonly saved = inject(SavedTournaments);
  private readonly enabled = inject(APP_CONFIG, { optional: true })?.setupCardsEnabled ?? false;
  private cohortNow: SetupCohort | null = null;
  private flowNow: SetupFlowKind | null = null;
  private unreported = false;

  /** Whether the new screen exists for this deploy; the switch links show only then. */
  get available(): boolean {
    return this.enabled;
  }

  /**
   * Decides the cohort (and the flow) now, without telling analytics: the shell calls it before it loads or saves
   * anything, while the device is still as the person left it, and analytics is not started yet at that point. The
   * `setup_flow_assigned` event goes out with the next read.
   */
  decide(): void {
    this.resolve(false);
  }

  cohort(): SetupCohort {
    return this.resolve().cohort;
  }

  flow(): SetupFlowKind {
    return this.resolve().flow;
  }

  /** The properties every setup event and the creation events carry. */
  properties(): { setup_flow: SetupFlowKind; setup_cohort: SetupCohort } {
    const { flow, cohort } = this.resolve();
    return { setup_flow: flow, setup_cohort: cohort };
  }

  /** The person's own choice, from the link on either screen. It sticks for the next tournament. */
  switchTo(flow: SetupFlowKind): void {
    const { flow: from } = this.resolve();
    if (!this.enabled || from === flow) return;
    this.flowNow = flow;
    this.write(FLOW_KEY, flow);
    this.analytics.capture('setup_flow_switched', { from, to: flow, setup_cohort: this.cohort() });
  }

  private resolve(report = true): { flow: SetupFlowKind; cohort: SetupCohort } {
    if (!this.cohortNow) {
      const stored = this.read(COHORT_KEY);
      if (stored === 'new' || stored === 'returning') this.cohortNow = stored;
      else {
        this.cohortNow = this.deviceIsEmpty() ? 'new' : 'returning';
        this.write(COHORT_KEY, this.cohortNow);
        this.unreported = true;
      }
    }
    if (!this.flowNow) {
      const stored = this.read(FLOW_KEY);
      if (this.enabled && (stored === 'cards' || stored === 'classic')) this.flowNow = stored;
      else if (this.enabled) {
        // Only a device that is still empty goes to the new screen; one that made tournaments in the baseline weeks does not.
        this.flowNow = this.cohortNow === 'new' && this.deviceIsEmpty() ? 'cards' : 'classic';
        this.write(FLOW_KEY, this.flowNow);
        this.unreported = true;
      }
    }
    // With the flag off the flow is classic but not remembered, so a later deploy with the flag on still assigns it.
    const flow = this.enabled ? (this.flowNow ?? 'classic') : 'classic';
    if (report && this.unreported) {
      this.unreported = false;
      this.analytics.capture('setup_flow_assigned', { flow, setup_cohort: this.cohortNow });
    }
    return { flow, cohort: this.cohortNow };
  }

  private deviceIsEmpty(): boolean {
    try {
      return this.storage.loadTournament() === null && this.saved.library.list().length === 0;
    } catch {
      return false;
    }
  }

  private read(key: string): string | null {
    try {
      return this.local.getItem(key);
    } catch {
      return null;
    }
  }

  private write(key: string, value: string): void {
    try {
      this.local.setItem(key, value);
    } catch {
      // Storage blocked: the value lives for this session only.
    }
  }
}
