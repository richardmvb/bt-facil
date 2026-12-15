(() => {
  'use strict';

  const exactAllowlist = new Set([
    'setpoint.tournament.v1',
    'setpoint.library.v1',
    'setpoint.profile.v1',
    'setpoint.profile.prompted',
    'setpoint.offline.queue.v1',
    'setpoint.theme.v1',
    'setpoint.finals.view',
    'setpoint.landing.seen',
  ]);
  const prefixAllowlist = [
    'setpoint.library.v1.state.',
    'setpoint.sync.',
    'setpoint.local.live.',
    'setpoint.shared.',
    'setpoint.drafts.',
    'setpoint.final-report.',
    'setpoint.ranking.',
    'setpoint.tutorial.',
    'setpoint.projection.seen.',
  ];

  const isAllowed = (key) =>
    exactAllowlist.has(key) ||
    prefixAllowlist.some((prefix) => key.startsWith(prefix)) ||
    /^sb-[a-z0-9-]+-auth-token$/.test(key);

  document.querySelector('#export').addEventListener('click', () => {
    const items = {};
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key && isAllowed(key)) {
        const value = localStorage.getItem(key);
        if (value !== null) items[key] = value;
      }
    }

    if (Object.keys(items).length === 0) {
      document.querySelector('#status').textContent = 'Não há dados do BT Fácil neste dispositivo.';
      return;
    }

    const backup = {
      kind: 'bt-facil-device-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      items,
    };
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const date = backup.exportedAt.slice(0, 10);
    anchor.href = url;
    anchor.download = `bt-facil-dados-${date}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    document.querySelector('#status').textContent =
      'Arquivo exportado. Abra btfacil.com.br e use “Trazer dados de outro endereço”.';
    document.querySelector('#continue').hidden = false;
  });
})();
