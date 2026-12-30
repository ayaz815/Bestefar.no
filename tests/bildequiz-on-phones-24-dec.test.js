// `node --test tests/*.test.js` - BildeQuiz on phones and iPad (client WhatsApp 24 Dec 2026:
// "if you solve the challenge with the videos ... we can put ImageQuiz into phone and iPads
// lists as well. And later (when its properly developed) also the Kryssord").
// Upload only after the BildeQuiz videos are small and start at once (see ACCESS_CONTROL_PLAN.md).
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { execFileSync } = require("child_process");

const www = process.env.PLAYERS_ROOT || path.join(__dirname, "..", "httpd.www");
const app = process.env.APP_ROOT || path.join(www, "application");
const php = (harness, action, scenario) =>
  JSON.parse(execFileSync("php", [path.join(__dirname, "support", harness), app, action], { input: JSON.stringify(scenario), encoding: "utf8" }));
const row = (quiz_type, external_id) => ({ quiz_type, external_id, name: quiz_type + " " + external_id, question_count: 16, date: "2026-12-01", info: "" });
const render = (vars) => php("access_harness.php", "render", { vars: { quiz_type: "", sort: "", dir: "desc", access_message: "", ...vars } }).html;
const touchHidden = (html, type) => ({
  row: new RegExp(`<tr class="quiz-row"[^>]*data-category="${type}"[^>]*data-touch-hidden="1"`).test(html),
  link: new RegExp(`type=${type}" class="[^"]*" data-touch-hidden="1">`).test(html),
});

// 30 Dec 2026: Kryssord joined both lists (client 28 Dec: "an option in all catalogs").
test("the quiz list page gives phones and iPad AudioQuiz, VanligQuiz, BildeQuiz (+ Kryssord since 30 Dec)", () => {
  const out = php("controller_harness.php", "sporreleker", { get: {} });
  assert.deepStrictEqual(out.touch_types, ["AudioQuiz", "VanligQuiz", "BildeQuiz", "Kryssord"]);
  // 28 Dec 2026: BilderMusikk joined the PC list only ("in the PC catalog only").
  assert.deepStrictEqual(out.touch_types, out.catalog_args[0].filter((t) => t !== "BilderMusikk"), "the phone list = the PC list without BilderMusikk");
});

test("BildeQuiz rows and the BildeQuiz menu link are no longer hidden on touch screens", () => {
  const html = render({ quizzes: [row("AudioQuiz", "a1"), row("VanligQuiz", "p1"), row("BildeQuiz", "i1"), row("BildeQuiz", "i2")] });
  assert.deepStrictEqual(touchHidden(html, "BildeQuiz"), { row: false, link: false });
  assert.match(html, /type=BildeQuiz" class="">BildeQuiz<\/a>/);
  assert.strictEqual((html.match(/data-category="BildeQuiz"/g) || []).length, 2);
});

test("REGRESSION: AudioQuiz and VanligQuiz stay on phones", () => {
  const html = render({ quizzes: [row("AudioQuiz", "a1"), row("VanligQuiz", "p1")] });
  assert.deepStrictEqual(touchHidden(html, "AudioQuiz"), { row: false, link: false });
  assert.deepStrictEqual(touchHidden(html, "VanligQuiz"), { row: false, link: false });
});

test("REGRESSION: a type that is not on the phone list is still hidden there (BilderMusikk, PC only); Kryssord is shown", () => {
  const html = render({ quizzes: [row("BilderMusikk", "m1"), row("Kryssord", "k1"), row("BildeQuiz", "i1")] });
  assert.deepStrictEqual(touchHidden(html, "BilderMusikk"), { row: true, link: true });
  assert.deepStrictEqual(touchHidden(html, "Kryssord"), { row: false, link: false });
  assert.deepStrictEqual(touchHidden(html, "BildeQuiz"), { row: false, link: false });
});

test("REGRESSION: the PC list: the same three types + BilderMusikk (28 Dec 2026) + Kryssord (30 Dec 2026)", () => {
  const out = php("controller_harness.php", "sporreleker", { get: {} });
  assert.deepStrictEqual(out.catalog_args[0], ["AudioQuiz", "VanligQuiz", "BildeQuiz", "BilderMusikk", "Kryssord"]);
});
