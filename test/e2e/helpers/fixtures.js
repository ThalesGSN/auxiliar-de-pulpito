"use strict";
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const FIXTURES_DIR = path.join(ROOT, "test", "fixtures");

const fixtureText = (name) => fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8");
const fixtureJson = (name) => JSON.parse(fixtureText(name));
const exampleText = () => fs.readFileSync(path.join(ROOT, "app", "assets", "examples", "pt-BR.json"), "utf8");
const exampleJson = () => JSON.parse(exampleText());

/** Constants shared with the unit suite (typed once from PLAN.md). */
const EXPECTED = fixtureJson("expected-constants.json");

/** JSON.stringify(PROMPT_EXAMPLE, null, 2), as a chatbot would answer. */
const promptExampleText = () => JSON.stringify(fixtureJson("prompt-example.json"), null, 2);

module.exports = { ROOT, fixtureText, fixtureJson, exampleText, exampleJson, EXPECTED, promptExampleText };
