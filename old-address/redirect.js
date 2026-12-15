(() => {
  'use strict';

  const params = new URLSearchParams(location.search);
  const bare = !(params.has('live') || params.has('invite') || params.has('dashboardTournament') || params.has('tv'));
  const dataKeys = ['setpoint.tournament.v1', 'setpoint.library.v1'];
  const hasDeviceData = dataKeys.some((key) => localStorage.getItem(key) !== null);
  const isRoot = /^\/(?:setpoint-beach-tennis|bt-facil)\/?$/.test(location.pathname);

  if (bare && hasDeviceData && isRoot) {
    const base = location.pathname.startsWith('/setpoint-beach-tennis') ? '/setpoint-beach-tennis/' : '/bt-facil/';
    location.replace(`${base}exportar/`);
    return;
  }

  const rest = location.pathname.replace(/^\/setpoint-beach-tennis/, '').replace(/^\/bt-facil/, '');
  location.replace(`https://btfacil.com.br${rest}${location.search}${location.hash}`);
})();
