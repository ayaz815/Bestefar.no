// `node --test tests/*.test.js` - crosswords are called "Kryssord" everywhere on the
// website (client, 10 Dec 2026: "Yes Call it Kryssord all over"); old ?type=TekstQuiz
// links still open the crossword list. APP_ROOT can point at another copy of the application.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.join(__dirname, "..");
const app = process.env.APP_ROOT || path.join(root, "httpd.www", "application");
const www = path.join(app, "..");
const read = (f) => fs.readFileSync(f, "utf8");
const php = (harness, action, scenario) =>
  JSON.parse(execFileSync("php", [path.join(__dirname, "support", harness), app, action], { input: JSON.stringify(scenario), encoding: "utf8" }));

test("catalog: the crossword rows are the 'Kryssord' category (from the crossword API)", () => {
  const src = read(path.join(app, "models", "Admin_model.php"));
  const body = src.slice(src.indexOf("private function fetch_crosswords()"), src.indexOf("function get_quiz_info("));
  assert.ok(body.length > 0, "fetch_crosswords() exists");
  assert.match(body, /\/crossword\/all/);
  assert.match(body, /'quiz_type'\s*=> 'Kryssord'/);
  assert.match(src, /'Kryssord'\s*=> 'fetch_crosswords'/);
  assert.ok(!/'TekstQuiz'/.test(src), "no TekstQuiz key left");
});

// 19 Dec 2026: the client holds the crossword back ("postpone the Crossword until it works
// properly"), so the Kryssord list is out of the menu for now. Old ?type=TekstQuiz and
// ?type=Kryssord links open the whole list (without crosswords) instead of an empty page.
test("old links: ?type=TekstQuiz and ?type=Kryssord open the whole list while crosswords are held back", () => {
  const shown = ["AudioQuiz", "VanligQuiz", "BildeQuiz"];
  const shown28 = [...shown, "BilderMusikk"]; // BilderMusikk back on the list 28 Dec 2026 (PC only)
  for (const type of ["TekstQuiz", "Kryssord", "nonsense"]) {
    const out = php("controller_harness.php", "sporreleker", { get: { type, sort: "name", dir: "asc" } });
    assert.deepStrictEqual(out.catalog_args, [shown28, "name", "asc"], type);
    assert.strictEqual(out.quiz_type, "", type);
  }
  // REGRESSION: the shown categories and "Alle" work as before.
  assert.deepStrictEqual(php("controller_harness.php", "sporreleker", { get: { type: "VanligQuiz" } }).catalog_args, ["VanligQuiz", "date", "desc"]);
  assert.deepStrictEqual(php("controller_harness.php", "sporreleker", { get: { type: "BildeQuiz" } }).catalog_args, ["BildeQuiz", "date", "desc"]);
  assert.deepStrictEqual(php("controller_harness.php", "sporreleker", { get: {} }).catalog_args, [shown28, "date", "desc"]);
  assert.deepStrictEqual(php("controller_harness.php", "sporreleker", { get: { type: "BilderMusikk" } }).catalog_args, ["BilderMusikk", "date", "desc"]);
});

test("catalog page: no Kryssord in the filter now; a Kryssord row (when it comes back) still gets its PDF", () => {
  const rows = [{ quiz_type: "Kryssord", external_id: "c1", name: "Juleord", question_count: 14, date: "2026-12-01", info: "" }];
  const html = php("access_harness.php", "render", { vars: { quizzes: rows, quiz_type: "", sort: "", dir: "desc", access_message: "" } }).html;
  assert.doesNotMatch(html, /type=Kryssord/);
  assert.match(html, /https:\/\/api\.bestefar\.no\/api\/crossword\/pdf\/c1/);
  assert.match(html, /data-category="Kryssord"/, "the phone popup would show 'Kryssord'");
  const shownAgain = php("access_harness.php", "render", { vars: { quizzes: rows, quiz_type: "Kryssord", sort: "", dir: "desc", access_message: "", catalog_types: ["AudioQuiz", "Kryssord"], touch_types: ["AudioQuiz"] } }).html;
  assert.match(shownAgain, /Kategorier : Kryssord/);
  assert.match(shownAgain, /class="active" data-touch-hidden="1">Kryssord<\/a>/, "back in the list = back in the menu");
  const js = read(path.join(www, "assets", "frontend", "js", "sporreleker.js"));
  assert.match(js, /Kryssord: 'crossword'/, "phone popup print button");
});

test("nothing a visitor sees says 'TekstQuiz' any more (only the redirect for old links and a comment)", () => {
  const files = [
    path.join(app, "views", "frontend", "sporreleker.php"),
    path.join(www, "assets", "frontend", "js", "sporreleker.js"),
    path.join(app, "models", "Admin_model.php"),
    path.join(app, "models", "Access_model.php"),
    path.join(app, "models", "Order_model.php"),
  ];
  for (const f of files) {
    const code = read(f).split("\n").filter((l) => !/^\s*(\/\/|\*|#)/.test(l)).join("\n");
    assert.ok(!/TekstQuiz/.test(code), `${path.basename(f)} still says TekstQuiz`);
  }
  const home = read(path.join(app, "controllers", "Home.php"));
  assert.strictEqual((home.match(/'TekstQuiz'/g) || []).length, 1, "only the old-link check");
});

test("REGRESSION: the plan name 'Audio Quiz og Tekst Quiz i ett år' is the client's wording and stays (it opens AudioQuiz + Vanlig Quiz)", () => {
  const helper = read(path.join(app, "helpers", "order_helper.php"));
  assert.match(helper, /'audio_simple' => array\('label' => 'Audio Quiz og Tekst Quiz i ett år', 'price' => 1800/);
});
