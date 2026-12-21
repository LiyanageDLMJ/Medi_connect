const test = require("node:test");
const assert = require("node:assert/strict");
const { rejectMongoOperators, validateBody } = require("../src/middleware/c02Validation");
const { jobSearchSchema, profileUpdateSchema, applicationStatusSchema } = require("../src/validation/c02Schemas");

test("rejects MongoDB operators in body and query", () => {
  const cases = [
    { body: { status: { $ne: "CLOSED" } }, query: {} },
    { body: {}, query: { status: { $ne: "CLOSED" } } },
  ];

  for (const input of cases) {
    let status;
    rejectMongoOperators(
      { body: input.body, query: input.query },
      { status(code) { status = code; return this; }, json() { return this; } },
      () => assert.fail("operator request should be rejected")
    );
    assert.equal(status, 400);
  }
});

test("strict schemas reject extra fields and wrong types", () => {
  assert.equal(profileUpdateSchema.safeParse({ name: "User", password: "secret" }).success, false);
  assert.equal(jobSearchSchema.safeParse({ status: "OPEN", extra: true }).success, false);
  assert.equal(jobSearchSchema.safeParse({ status: 3 }).success, false);
  assert.equal(applicationStatusSchema.safeParse({ status: "unknown" }).success, false);
});

test("body allowlist middleware replaces request body with parsed fields", () => {
  const req = { body: { name: "User" } };
  validateBody(profileUpdateSchema)(req, {}, () => assert.equal(req.body.name, "User"));
});
