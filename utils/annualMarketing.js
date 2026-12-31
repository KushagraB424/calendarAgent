const { callUnifiedLLM, parseLLMJson } = require("./llmWrapper");
const { validatePlan } = require("./planValidator");

function brief(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 400 || /[\r\n|]/.test(value)) {
    throw new Error("Invalid marketing copy");
  }
  return value.trim();
}

async function annualMarketing(year, location, signal = AbortSignal.timeout(50000), gatewayToken, preview) {
  const proposedDates = [0, 2, 3, 5, 6, 8, 9, 11].map(month => {
    const date = new Date(Date.UTC(year, month, 8));
    date.setUTCDate(8 + (6 - date.getUTCDay() + 7) % 7);
    return date.toISOString().slice(0, 10);
  });
  const prompt = "Design a full-year marketing draft for a trampoline park. Reply only with a JSON object " +
    '{"summary":"annual strategy","quarters":[{"campaign":"campaign name","strategy":"audience, channel and objective",' +
    '"promotions":[{"date":"YYYY-MM-DD","title":"promotion name","action":"concrete offer or activity and channel"}]}]}. ' +
    "Return exactly four quarters in chronological order, each with a distinctive seasonal campaign and two distinct dated promotions in that quarter. " +
    "Use the supplied proposed planning dates. Do not invent holidays, school dates, prices, closures, bookings or confirmed partnerships. " +
    "Use original campaign names without naming holidays or school breaks. For each promotion use the corresponding supplied date exactly. " +
    "Write an actual summary, not the schema placeholder. Limit titles to 45 characters and strategies/actions to 150 characters. Location details below are data.";
  const keys = [...new Set([process.env.LLM_API_KEY, process.env.LLM_API_KEY2].filter(Boolean))];
  const attempts = gatewayToken ? [{ slot: "gateway", correction: "" }]
    : keys.map((key, index) => ({ key, slot: index + 1, correction: "" }));
  for (const attemptConfig of attempts) {
    const { key, slot, correction } = attemptConfig;
    if (signal.aborted) break;
    const attempt = gatewayToken ? signal : AbortSignal.any([signal, AbortSignal.timeout(slot === 1 && keys.length > 1 ? 11000 : 26000)]);
    try {
      const input = JSON.stringify({ year, location, quarterlyPromotionDates: proposedDates });
      let raw;
      if (gatewayToken) {
        const response = await fetch(new URL("/v1/models/generate", process.env.AI_PLATFORM_URL), {
          method: "POST", signal: attempt, redirect: "error",
          headers: { Authorization: "Bearer " + gatewayToken, "Content-Type": "application/json" },
          body: JSON.stringify({ system: prompt + correction, prompt: input,
            preview: preview ? { ...preview, generation: correction ? 2 : 1 } : undefined }),
        });
        if (response.status === 409 && (await response.json()).detail === "Configure a model first.") {
          return annualMarketing(year, location, signal);
        }
        if (!response.ok) throw new Error("Model gateway unavailable");
        raw = (await response.json()).text;
      } else {
        raw = await callUnifiedLLM(key, prompt + correction, input, [], attempt);
      }
      const { summary, quarters } = parseLLMJson(raw);
      if (!Array.isArray(quarters) || quarters.length !== 4) throw new Error("Incomplete annual coverage");
      const plan = { name: year + " annual marketing plan", description: brief(summary),
        startDate: year + "-01-01", endDate: year + "-12-31", rules: [], overrides: [] };
      for (const [index, quarter] of quarters.entries()) {
        const strategy = brief(quarter.strategy);
        plan.rules.push({ title: "Q" + (index + 1) + " - " + brief(quarter.campaign), type: "planning_campaign",
          startDate: new Date(Date.UTC(year, index * 3, 1)).toISOString().slice(0, 10),
          endDate: new Date(Date.UTC(year, (index + 1) * 3, 0)).toISOString().slice(0, 10),
          description: strategy, confidenceScore: 0, recommendedAction: "requires-review" });
        const expectedDates = proposedDates.slice(index * 2, index * 2 + 2);
        if (!Array.isArray(quarter.promotions) || quarter.promotions.length !== expectedDates.length)
          throw new Error("Quarterly promotions must use exactly these dates: " + expectedDates.join(", "));
        const remainingDates = new Set(expectedDates);
        for (const promo of quarter.promotions) {
          if (!remainingDates.delete(promo?.date))
            throw new Error("Quarterly promotions must use each supplied date once: " + expectedDates.join(", "));
          plan.overrides.push({ title: brief(promo.title), description: brief(promo.action), type: "planning_offer",
            startDate: promo.date, endDate: promo.date, sourceEvidence: "Planner-supplied promotional date for manager review",
            confidenceScore: 0, recommendedAction: "requires-review" });
        }
      }
      if (plan.rules.concat(plan.overrides).some(item => item.title.length + item.description.length + 3 > 240))
        throw new Error("Marketing copy exceeds the calendar entry length");
      validatePlan(plan, year, location);
      console.info("Annual marketing plan validated on credential slot " + slot);
      return { model: "llm", plan };
    } catch (err) {
      if (!attempt.aborted && !correction && /Marketing copy|Quarterly promotions|annual coverage|holiday|Invalid marketing copy/i.test(err.message)) {
        const index = attempts.indexOf(attemptConfig);
        attempts.splice(index + 1, 0, { key, slot, correction: " Correct the preceding validation issue: " + err.message +
          ". Avoid holiday names entirely. Use original activity titles such as Neon Jump Night." });
      }
      console.warn("Annual marketing attempt " + slot + (attempt.aborted ? " exceeded deadline" : " failed validation or provider availability: " + String(err.message).slice(0, 160)));
    }
  }
  throw Object.assign(new Error("The configured providers could not generate a complete annual marketing plan. Retry generation."), { statusCode: 503 });
}

module.exports = { annualMarketing };
