/// <reference path="../pb_data/types.d.ts" />
// Vuoro runs behind the Caddy container on the server. Caddy adds the phone's IP
// to X-Forwarded-For; PocketBase must read it (rightmost value = the one Caddy added), or every
// request looks like it comes from Caddy and 5 wrong codes from anyone would lock everybody out.
migrate((app) => {
  const s = app.settings();
  s.meta.appName = "Vuoro";
  s.trustedProxy.headers = ["X-Forwarded-For"];
  s.trustedProxy.useLeftmostIP = false;
  app.save(s);
}, (app) => {
  const s = app.settings();
  s.trustedProxy.headers = [];
  app.save(s);
});
