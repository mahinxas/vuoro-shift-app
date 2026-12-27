/// <reference path="../pb_data/types.d.ts" />
// Deleting clock-ins. The owner can delete any; a worker may delete their own only in the safe cases the
// hook allows (accidental punch under 5 minutes, or withdrawing their own unapproved missed punch).
// Any other delete is a request (del_req) that the owner approves in Pending; the hours keep counting meanwhile.
migrate((app) => {
  const c = app.findCollectionByNameOrId("punches");
  c.fields.add(new BoolField({ name: "del_req" }));
  c.deleteRule = '@request.auth.kind = "owner" || staffId = @request.auth.id';
  app.save(c);
}, (app) => {
  const c = app.findCollectionByNameOrId("punches");
  c.fields.removeByName("del_req");
  c.deleteRule = '@request.auth.kind = "owner"';
  app.save(c);
});
