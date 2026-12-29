
test("failed staff provisioning revokes the newly invited Auth identity", () => {
  const assignmentFailure = source.indexOf("if (assignmentError || assignment?.success !== true)");
  const deleteUser = source.indexOf("adminClient.auth.admin.deleteUser(invited.user.id)", assignmentFailure);
  const failureResponse = source.indexOf("return json(500", assignmentFailure);
  assert.ok(assignmentFailure >= 0, "assignment failure branch must exist");
  assert.ok(deleteUser > assignmentFailure, "failed assignment must revoke the new invitation identity");
  assert.ok(failureResponse > deleteUser, "cleanup must be attempted before reporting failure");
  assert.match(source, /pending invitation could not be revoked/);
  assert.match(source, /pending invitation was revoked/);
  assert.doesNotMatch(source.slice(assignmentFailure, source.indexOf("return json(200", assignmentFailure)), /invitedUserId/);
});