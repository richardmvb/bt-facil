import { ChangeDetectionStrategy, Component, inject, Injector, input, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonComponent } from '@ui/button/button.component';
import type { DeviceBackupImportOutcome, DeviceBackupService } from '../core/device-backup';

@Component({
  selector: 'app-device-backup-import',
  imports: [ButtonComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  template: `
    <button uiButton variant="secondary" type="button" (click)="fileInput.click()" [disabled]="sessionConflict()">
      {{ action() }}
    </button>
    <input #fileInput type="file" accept="application/json,.json" (change)="importBackup($event)" hidden />
    @if (importError(); as error) {
      <p role="alert">
        {{
          (error === 'too-large'
            ? 'common.deviceBackup.tooLarge'
            : error === 'invalid'
              ? 'common.deviceBackup.invalid'
              : error === 'storage'
                ? 'common.deviceBackup.storage'
                : 'common.deviceBackup.conflict'
          ) | transloco
        }}
      </p>
    }
    @if (sessionConflict()) {
      <p role="alert">{{ 'common.deviceBackup.sessionConflict' | transloco }}</p>
      <button uiButton variant="secondary" type="button" (click)="finishImport()">
        {{ 'common.deviceBackup.continue' | transloco }}
      </button>
    }
  `,
})
export class DeviceBackupImportComponent {
  readonly action = input.required<string>();
  protected readonly importError = signal<Exclude<DeviceBackupImportOutcome, { ok: true }>['reason'] | null>(null);
  protected readonly sessionConflict = signal(false);
  private readonly injector = inject(Injector);
  private backups?: DeviceBackupService;

  protected async importBackup(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.importError.set(null);
    // Loaded on the first file: the parser and the merge rules stay out of the dialog's bundle until someone imports.
    const { DeviceBackupService } = await import('../core/device-backup');
    this.backups = this.injector.get(DeviceBackupService);
    const result = await this.backups.importFile(file);
    if (!result.ok && result.reason === 'session-conflict') this.sessionConflict.set(true);
    else if (!result.ok) this.importError.set(result.reason);
  }

  protected finishImport(): void {
    const result = this.backups?.confirmImport();
    if (result && !result.ok) {
      this.sessionConflict.set(false);
      this.importError.set(result.reason);
    }
  }
}
