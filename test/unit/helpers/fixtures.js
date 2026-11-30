"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { ROOT } = require("./load-core");

const FIXTURES_DIR = path.join(ROOT, "test", "fixtures");
const EXAMPLE_PATH = path.join(ROOT, "examples", "sermao-exemplo.json");

const fixtureText = (name) => fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8");
const fixtureJson = (name) => JSON.parse(fixtureText(name));
const exampleText = () => fs.readFileSync(EXAMPLE_PATH, "utf8");
const exampleJson = () => JSON.parse(exampleText());

/** Constants typed once from PLAN.md and shared by the unit and E2E suites. */
const EXPECTED = fixtureJson("expected-constants.json");

/** Fixture files whose content must validate (ok: true). Text is what a user would paste. */
const VALID_FIXTURE_TEXTS = () => [
  ["legacy-shape.json", JSON.stringify({ schemaVersion: 1, ...fixtureJson("legacy-shape.json") })],
  ["timer-sermon.json", fixtureText("timer-sermon.json")],
  ["sub-minute.json", fixtureText("sub-minute.json")],
  ["cover-only.json", fixtureText("cover-only.json")],
  ["no-version.json", fixtureText("no-version.json")],
  ["no-label.json", fixtureText("no-label.json")],
  ["collision-a.json", fixtureText("collision-a.json")],
  ["collision-b.json", fixtureText("collision-b.json")],
  ["malicious.json", fixtureText("malicious.json")],
  ["warnings.json", fixtureText("warnings.json")],
  ["prompt-example.json", fixtureText("prompt-example.json")],
  ["appearance.json", fixtureText("appearance.json")], // PLAN-editor 3.6
  ["examples/sermao-exemplo.json", exampleText()],
];

module.exports = {
  FIXTURES_DIR,
  EXAMPLE_PATH,
  fixtureText,
  fixtureJson,
  exampleText,
  exampleJson,
  EXPECTED,
  VALID_FIXTURE_TEXTS,
};
