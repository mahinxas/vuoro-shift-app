/// <reference path="../pb_data/types.d.ts" />
// Turn on PocketBase's built-in request limits (per address). Protects the admin login at /_/ from
// password guessing and the API from floods. Sized so a shop with several phones on one Wi-Fi is fine.
migrate((app) => {
  const s = app.settings();
  s.rateLimits.enabled = true;
  s.rateLimits.rules = [
    { label: "*:auth", maxRequests: 5, duration: 60 },               // admin / account logins
    { label: "/api/vuoro/pin-login", maxRequests: 30, duration: 60 }, // code sign-in (wrong codes are limited separately)
    { label: "*:create", maxRequests: 40, duration: 10 },
    { label: "/api/", maxRequests: 300, duration: 10 },
  ];
  app.save(s);
}, (app) => {
  const s = app.settings();
  s.rateLimits.enabled = false;
  app.save(s);
});
