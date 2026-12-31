const express = require("express");
const { timingSafeEqual } = require("node:crypto");
const { mkdirSync } = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

function locationRegistry() {
  const router = express.Router();
  let database;
  function store() {
    if (!database) {
      const file = process.env.CALENDAR_LOCATION_DB || path.join(__dirname, "../data/locations.sqlite");
      mkdirSync(path.dirname(file), { recursive: true });
      const db = new DatabaseSync(file);
      db.exec("CREATE TABLE IF NOT EXISTS locations (id INTEGER PRIMARY KEY, name TEXT NOT NULL)");
      database = db;
    }
    return database;
  }
  function authenticate(req, res, next) {
    const token = process.env.CALENDAR_REGISTRY_TOKEN;
    if (!token) return res.status(503).json({ error: "Calendar location registry credentials are missing." });
    const expected = Buffer.from("Bearer " + token);
    const actual = Buffer.from(req.get("Authorization") || "");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return res.sendStatus(403);
    next();
  }
  const fields = "id, id AS venue_id, name";
  router.get("/venues/:locationId/new-year-proposal/:year", authenticate, (req, res) => {
    const { locationId, year } = req.params;
    if (!/^[1-9]\d*$/.test(locationId) || !/^20\d{2}$/.test(year)) {
      return res.status(400).json({ error: "Choose a valid location and year." });
    }
    if (!store().prepare("SELECT id FROM locations WHERE id=?").get(locationId)) {
      return res.status(404).json({ error: "Enable Calendar Agent for this location first." });
    }
    const date = require("../utils/canadianCalendarHelper").getCanadianHolidays(Number(year)).newYear;
    res.json({
      date, title: "New Year's Day", name: "New Year's Day " + year,
      description: "Calendar Agent proposes January 1 for manager review. Confirm local opening hours and staffing before activating this plan.",
    });
  });
  router.post(["/venues/:locationId/annual-holidays", "/venues/:locationId/annual-marketing"], authenticate, async (req, res, next) => {
    const location = store().prepare("SELECT id, name FROM locations WHERE id=?").get(req.params.locationId);
    if (!location) return res.status(404).json({ error: "Enable Calendar Agent for this location first." });
    const { year, organizationId, country, state } = req.body;
    if (!/^20\d{2}$/.test(String(year)) || !Number.isSafeInteger(organizationId) || organizationId < 1)
      return res.status(400).json({ error: "Invalid annual holiday request." });
    try {
      const details = { country, state, name: location.name };
      const result = req.path.endsWith("/annual-marketing")
        ? await require("../utils/annualMarketing").annualMarketing(Number(year), details, undefined,
            process.env[`AI_MODELS_GENERATE_${organizationId}_${location.id}`], req.body.preview)
        : await require("../utils/annualHolidays").annualHolidays(Number(year), details, AbortSignal.timeout(9000));
      res.json({ ...result, locationId: location.id, organizationId });
    } catch (error) {
      res.status(error.statusCode || 500).json({ error: error.statusCode ? error.message : "Annual proposal failed validation." });
    }
  });
  router.get("/locations", authenticate, (_req, res) => {
    res.json(store().prepare("SELECT " + fields + " FROM locations ORDER BY name,id").all());
  });
  router.put("/venues/:locationId", authenticate, (req, res) => {
    const id = Number(req.params.locationId);
    const name = req.body?.name;
    if (!/^[1-9]\d*$/.test(req.params.locationId) || !Number.isSafeInteger(id) || typeof name !== "string" || !name.trim() || name.length > 255)
      return res.status(400).json({ error: "A valid location ID and name are required." });
    res.json(store().prepare("INSERT INTO locations(id,name) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name RETURNING " + fields).get(id, name.trim()));
  });
  return router;
}
module.exports = locationRegistry;
