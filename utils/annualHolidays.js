const { getCanadianHolidays } = require("./canadianCalendarHelper");
const { callUnifiedLLM, parseLLMJson } = require("./llmWrapper");
const { validatePlan } = require("./planValidator");

const holidays = {
  newYear: "New Year's Day", familyDay: "Family Day", goodFriday: "Good Friday",
  victoriaDay: "Victoria Day", canadaDay: "Canada Day", labourDay: "Labour Day",
  thanksgiving: "Thanksgiving", christmas: "Christmas Day", boxingDay: "Boxing Day",
};

async function annualHolidays(year, location, signal) {
  if (!Number.isInteger(year) || year < 2000 || year > 2099 ||
      !/^(canada|ca)$/i.test(location.country) || !/^(ontario|on)$/i.test(location.state)) {
    throw Object.assign(new Error("Annual holiday rules require an Ontario location and supported year."), { statusCode: 422 });
  }
  const dates = getCanadianHolidays(year);
  const overrides = Object.entries(holidays).map(([key, title]) => ({
    title, type: "planning_holiday", startDate: dates[key], endDate: dates[key],
    sourceEvidence: "Ontario holiday date rule: " + key, confidenceScore: 100, recommendedAction: "requires-review",
  }));
  let model = "calendar-rules";
  let note = "Review local opening hours, observed days and staffing before approval.";
  // Dates and entries are authoritative. Only the review note needs model generation.
  for (const key of [...new Set([process.env.LLM_API_KEY, process.env.LLM_API_KEY2].filter(Boolean))]) {
    if (signal.aborted) break;
    try {
      const attempt = AbortSignal.any([signal, AbortSignal.timeout(4000)]);
      const raw = await callUnifiedLLM(key, 'Return JSON {"note":"..."} with one short manager review suggestion. Do not assert closures, prices or local hours.',
        JSON.stringify({ year, region: "Ontario", holidays: overrides.map(({ title, startDate }) => [title, startDate]) }), [], attempt);
      const { note: suggestion } = parseLLMJson(raw);
      if (typeof suggestion !== "string" || !suggestion.trim() || suggestion.length > 500) continue;
      note = suggestion.trim();
      model = "calendar-rules-with-llm-note";
      break;
    } catch { /* Provider unavailability cannot invalidate calculated dates. */ }
  }
  const plan = { name: year + " Ontario holiday plan", description: note, startDate: year + "-01-01",
    endDate: year + "-12-31", rules: [], overrides };
  validatePlan(plan, year, location);
  return { model, plan };
}
module.exports = { annualHolidays };
