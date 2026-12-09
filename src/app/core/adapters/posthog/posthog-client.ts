import { isPlatformBrowser } from '@angular/common';
import { inject, Injectable, InjectionToken, isDevMode, PLATFORM_ID, signal } from '@angular/core';
import type posthog from 'posthog-js';
import { APP_CONFIG } from '../../ports/app-config.port';

export interface PostHogSettings {
  apiKey?: string;
  apiHost?: string;
  production: boolean;
  /** Sent with every event as `build_id` and `app_version`, so numbers (Web Vitals included) compare per release. */
  buildId: string;
  buildVersion?: number;
}

type PostHogSdk = typeof posthog;

/** Loads the SDK only for a configured deploy; tests can provide a synchronous or asynchronous fake. */
export const POSTHOG_SDK = new InjectionToken<() => PostHogSdk | Promise<PostHogSdk>>('PostHogSdk', {
  providedIn: 'root',
  factory: () => () => import('posthog-js').then((module) => module.default),
});

export const POSTHOG_SETTINGS = new InjectionToken<PostHogSettings>('PostHogSettings', {
  providedIn: 'root',
  factory: () => {
    const config = inject(APP_CONFIG);
    return {
      apiKey: config.posthogKey,
      apiHost: config.posthogHost,
      production: config.production,
      buildId: config.buildId,
      buildVersion: config.buildVersion,
    };
  },
});

/**
 * Owns the PostHog SDK: whether it is running and how it is configured. The three adapters
 * (analytics, errors, surveys) share it, so the SDK is initialized once and nothing outside
 * this folder sees it.
 */
@Injectable({ providedIn: 'root' })
export class PostHogClient {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly loadSdk = inject(POSTHOG_SDK);
  private readonly settings = inject(POSTHOG_SETTINGS);
  private readonly active = signal(false);
  private instance: PostHogSdk | null = null;
  private loading: Promise<PostHogSdk | null> | null = null;
  private pending: ((sdk: PostHogSdk) => void)[] = [];

  get isRunning(): boolean {
    return this.active();
  }

  /** Runs calls in order once startup has completed, or ignores them before start or without configuration. */
  execute(call: (sdk: PostHogSdk) => void): void {
    if (!this.isRunning) return;
    if (this.instance) call(this.instance);
    else this.pending.push(call);
  }

  /** Resolves once startup completes, so a survey requested during loading is not lost. */
  ready(): Promise<PostHogSdk | null> {
    return this.instance ? Promise.resolve(this.instance) : (this.loading ?? Promise.resolve(null));
  }

  start(): void {
    if (!this.browser || this.isRunning) return;
    const { apiKey, apiHost, production, buildId, buildVersion } = this.settings;
    if (!apiKey || !apiHost) {
      if (isDevMode()) {
        const variableName = apiKey ? 'NG_APP_POSTHOG_HOST' : 'NG_APP_POSTHOG_PROJECT_TOKEN';
        console.warn(`${variableName} is not configured; PostHog analytics are disabled in this local session.`);
      }
      return;
    }
    this.active.set(true);
    try {
      const sdk = this.loadSdk();
      if (sdk instanceof Promise) {
        this.loading = sdk
          .then((loaded) => {
            this.initialize(loaded, apiKey, apiHost, production, buildId, buildVersion);
            return loaded;
          })
          .catch((error: unknown) => {
            this.failed(error);
            return null;
          });
      } else {
        this.initialize(sdk, apiKey, apiHost, production, buildId, buildVersion);
      }
    } catch (error) {
      this.failed(error);
    }
  }

  private initialize(
    sdk: PostHogSdk,
    apiKey: string,
    apiHost: string,
    production: boolean,
    buildId: string,
    buildVersion: number | undefined,
  ): void {
    sdk.init(apiKey, {
      api_host: apiHost,
      capture_exceptions: true,
      disable_capture_url_hashes: true,
      // Os tokens do convite (?invite=) e do link ao vivo (?live=) ficam na URL; o PostHog envia <masked> no lugar deles.
      mask_personal_data_properties: true,
      custom_personal_data_properties: ['invite', 'live'],
      // Web Vitals (LCP, CLS, FCP, INP) de usuários reais, como eventos $web_vitals.
      capture_performance: { web_vitals: true },
      logs: {
        serviceName: 'setpoint-web',
        environment: production ? 'production' : 'development',
      },
    });
    sdk.register({
      app_version: buildVersion === undefined ? 'dev' : String(buildVersion),
      build_id: buildId,
    });
    this.instance = sdk;
    for (const call of this.pending) call(sdk);
    this.pending = [];
  }

  private failed(error: unknown): void {
    this.instance = null;
    this.loading = null;
    this.pending = [];
    this.active.set(false);
    console.error('Failed to start PostHog analytics', error);
  }
}
