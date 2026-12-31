const test = require("node:test");
const assert = require("node:assert/strict");
const { annualMarketing } = require("./utils/annualMarketing");

const dates = ["2027-01-09", "2027-03-13", "2027-04-10", "2027-06-12",
  "2027-07-10", "2027-09-11", "2027-10-09", "2027-12-11"];

function fixtureQuarters() {
  return Array.from({ length: 4 }, (_, i) => ({
    campaign: "Group bookings", strategy: "Reach local teams by email.",
    promotions: dates.slice(2 * i, 2 * i + 2).map(date => ({
      date, title: "Team jump " + date, action: "Offer a group session through email.",
    })),
  }));
}

test("busy primary provider falls back to full model output, all providers busy return 503", async t => {
  t.mock.method(global, "fetch", async (_url, options) => {
    if (options.headers.Authorization === "Bearer sk-test-primary" || unavailable)
      return Response.json({ error: { message: "Provider busy" } }, { status: 503 });
    const quarters = fixtureQuarters();
    return Response.json({ choices: [{ message: { content: JSON.stringify({ summary: "Build group bookings.", quarters }) } }] });
  });
  let unavailable = false;
  process.env.LLM_API_KEY = "sk-test-primary";
  process.env.LLM_API_KEY2 = "sk-test-secondary";
  const location = { name: "Test location", country: "CA", state: "ON" };
  const { model, plan } = await annualMarketing(2027, location);
  assert.equal(model, "llm");
  assert.deepEqual(plan.rules.map(rule => [rule.startDate, rule.endDate]), [
    ["2027-01-01", "2027-03-31"], ["2027-04-01", "2027-06-30"],
    ["2027-07-01", "2027-09-30"], ["2027-10-01", "2027-12-31"],
  ]);
  assert.equal(plan.overrides.length, 8);
  unavailable = true;
  await assert.rejects(annualMarketing(2027, location), { statusCode: 503 });
});

for (const scenario of ["wrong date", "duplicate date", "extra promotion"]) {
  test("rejects " + scenario + " even within the correct quarter", async t => {
    t.mock.method(global, "fetch", async () => {
      const quarters = fixtureQuarters();
      const promos = quarters[0].promotions;
      if (scenario === "wrong date") promos[0].date = "2027-01-10";
      if (scenario === "duplicate date") promos[1].date = promos[0].date;
      if (scenario === "extra promotion") promos.push({ ...promos[0], date: "2027-02-01" });
      return Response.json({ choices: [{ message: { content: JSON.stringify({ summary: "Group bookings.", quarters }) } }] });
    });
    process.env.LLM_API_KEY = "sk-test-primary";
    delete process.env.LLM_API_KEY2;
    await assert.rejects(annualMarketing(2027, { country: "CA", state: "ON" }), { statusCode: 503 });
  });
}
