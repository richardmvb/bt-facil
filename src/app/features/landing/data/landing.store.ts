import { inject, Injectable } from '@angular/core';
import { ANALYTICS } from '../../../core/ports/analytics.port';
import { APP_CONFIG, versionLabel } from '../../../core/ports/app-config.port';
import { LOCAL_STORE } from '../../../core/ports/key-value-store.port';
import { markLandingSeen } from './landing-visit';

/** Which "Criar torneio" button was used: the hero, the header, the phone's bottom bar or the final call. */
export type LandingCtaSource = 'hero' | 'nav' | 'sticky' | 'final';
/** The format pages (public/formatos/<page>/index.html) the format cards open. */
export type LandingFormatPage = 'super-8' | 'super-12' | 'super-16' | 'super-misto' | 'grupos' | 'duplas-fixas';

/**
 * The landing page's state and actions. Provided by `LandingComponent`, so it lives and dies with the page.
 * Leaving the landing is remembered on the device, so the next visit opens the app.
 */
@Injectable()
export class LandingStore {
  private readonly local = inject(LOCAL_STORE);
  private readonly analytics = inject(ANALYTICS);
  private readonly config = inject(APP_CONFIG);
  readonly versionLabel = versionLabel(this.config);
  /** The TV section only shows where the TV mode is on, so the page never promises what the build lacks. */
  readonly tvModeEnabled = this.config.tvModeEnabled;
  /** The questions of "Antes do primeiro torneio" (`faq.<id>`); the TV one only where the TV mode is on. */
  readonly questions = [
    'install',
    'free',
    'accounts',
    'offline',
    'tieBreak',
    ...(this.tvModeEnabled ? ['tv'] : []),
    'saved',
  ];

  /** "Criar meu torneio" / "Criar torneio". */
  start(source: LandingCtaSource): void {
    markLandingSeen(this.local);
    this.analytics.capture('landing_cta_clicked', { source });
  }

  /**
   * A format card opens that format's page, not the app, so the landing is not marked as seen: the page's
   * "Criar meu torneio" comes back to the landing.
   */
  openFormat(format: LandingFormatPage): void {
    this.analytics.capture('landing_cta_clicked', { source: 'format', format });
  }

  /** "Retomar um torneio" / "Meus torneios": the organizer goes to the saved tournaments. */
  resume(): void {
    markLandingSeen(this.local);
    this.analytics.capture('landing_library_clicked');
  }
}
