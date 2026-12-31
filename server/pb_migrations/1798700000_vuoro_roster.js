/// <reference path="../pb_data/types.d.ts" />
// Assigning a whole month from the roster PDF.
//  - users.can_roster: the owner may let a worker upload the roster (Team → worker). Off for everybody at first.
//  - users.roster_names: what the person is called on the printed roster, when it differs from the name in Vuoro.
//  - roster_uploads: who uploaded which month and what changed. Written only by the server.
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  users.fields.add(new BoolField({ name: "can_roster" }));
  users.fields.add(new JSONField({ name: "roster_names", maxSize: 2000 }));
  app.save(users);

  const uploads = new Collection({
    type: "base",
    name: "roster_uploads",
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null, // read through /api/vuoro/roster
    fields: [
      { name: "by", type: "relation", collectionId: users.id, maxSelect: 1, cascadeDelete: false },
      { name: "at", type: "number" },
      { name: "month", type: "text" },
      { name: "shop", type: "text" },
      { name: "added", type: "number" },
      { name: "changed", type: "number" },
      { name: "removed", type: "number" },
    ],
  });
  app.save(uploads);
}, (app) => {
  app.delete(app.findCollectionByNameOrId("roster_uploads"));
  const users = app.findCollectionByNameOrId("users");
  users.fields.removeByName("can_roster");
  users.fields.removeByName("roster_names");
  app.save(users);
});
