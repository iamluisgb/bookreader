// Config para comprobar una web ya desplegada: no levanta ningún servidor local, las pruebas apuntan
// a SMOKE_BASE. Se usa desde `npm run smoke:filtros` al final de cada despliegue.
import base from './playwright.config';

export default {
  ...base,
  webServer: [],
  // `umami.disabled` lo respeta el propio tracker (u/s.js): sin esto cada despliegue deja en la
  // analítica visitas que no son de nadie.
  use: {
    ...base.use,
    baseURL: undefined,
    storageState: {
      cookies: [],
      origins: [{ origin: 'https://bookreader.raiatech.com', localStorage: [{ name: 'umami.disabled', value: '1' }] }],
    },
  },
};
