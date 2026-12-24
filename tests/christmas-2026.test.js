// `node --test tests/*.test.js` - Christmas look on bestefar.no, 24-28 Dec 2026:
// Santa hat on the logo, bow on the key (pictures), light snow in the black header (christmas.css).
// It must switch itself off after 5 days and change nothing else.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const repo = path.join(__dirname, "..");
const root = process.env.PLAYERS_ROOT || path.join(repo, "httpd.www");
const app = process.env.APP_ROOT || path.join(root, "application");
const harness = path.join(__dirname, "support", "christmas_harness.php");
const php = (...args) => execFileSync("php", [harness, app, ...args], { encoding: "utf8" });
const view = (name, state) => php("view", name, state);
const logoDir = path.join(root, "assets/frontend/images/logo");
const cssFile = path.join(root, "assets/frontend/css/christmas.css");
const css = () => fs.readFileSync(cssFile, "utf8");
const imgTags = (html) => [...html.matchAll(/<img [^>]*src="[^"]*images\/logo\/[^"]*"[^>]*>/g)].map((m) => m[0]);
const pngSize = (file) => { const b = fs.readFileSync(file); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

// ── on for exactly 5 days, Oslo time, whatever the server's time zone ─────────
test("on from 24 Dec 00:00 to 28 Dec 23:59:59 Oslo time, off before and after", () => {
  const cases = {
    "2026-12-23T23:59:59+01:00": "0",
    "2026-12-24T00:00:00+01:00": "1",
    "2026-12-26T12:00:00+01:00": "1",
    "2026-12-28T23:59:59+01:00": "1",
    "2026-12-29T00:00:00+01:00": "0",
    "2027-01-15T12:00:00+01:00": "0",
    "2027-12-25T12:00:00+01:00": "0", // not every Christmas: only this one was asked for
  };
  for (const [at, want] of Object.entries(cases)) assert.strictEqual(php("at", at), want, at);
});

test("the server's own time zone (Los Angeles on live) does not move the 5 days", () => {
  assert.strictEqual(php("at", "2026-12-23T14:59:59-08:00"), "0", "23 Dec 23:59:59 in Oslo");
  assert.strictEqual(php("at", "2026-12-23T15:00:00-08:00"), "1", "24 Dec 00:00 in Oslo");
  assert.strictEqual(php("at", "2026-12-28T14:59:59-08:00"), "1", "28 Dec 23:59:59 in Oslo");
  assert.strictEqual(php("at", "2026-12-28T15:00:00-08:00"), "0", "29 Dec 00:00 in Oslo");
});

test("without a time it uses the clock and answers true/false", () => {
  assert.match(php("now"), /^(true|false)$/);
});

// ── head.php: the snow stylesheet only in those days ─────────────────────────
test("head.php links christmas.css while on, and not at all while off", () => {
  assert.match(view("head", "on"), /<link rel="stylesheet" id="bf-christmas-css" href="https:\/\/bestefar\.no\/assets\/frontend\/css\/christmas\.css\?v=\d+" media="all" \/>/);
  assert.doesNotMatch(view("head", "off"), /christmas/);
});

// ── navigation.php: the pictures ─────────────────────────────────────────────
test("while on, both headers (PC and phone) show the Christmas logo and key at every size", () => {
  const tags = imgTags(view("navigation", "on"));
  assert.strictEqual(tags.length, 4, "logo + key, PC and phone header");
  const [logoPc, keyPc, logoPhone, keyPhone] = tags;
  for (const t of [logoPc, logoPhone]) {
    assert.match(t, /src="[^"]*\/logo_jul-982x333\.png"/);
    assert.match(t, /logo_jul-982x333\.png 982w, [^"]*logo_jul-300x101\.png 300w, [^"]*logo_jul-768x260\.png 768w/);
  }
  for (const t of [keyPc, keyPhone]) {
    assert.match(t, /src="[^"]*\/key_jul\.png"/);
    assert.match(t, /key_jul\.png 951w, [^"]*key_jul-300x129\.png 300w, [^"]*key_jul-768x329\.png 768w/);
  }
  assert.doesNotMatch(tags.join(""), /logo_3000|key_3-1/);
});

test("REGRESSION: while off, the header is exactly the normal logo and key", () => {
  const tags = imgTags(view("navigation", "off"));
  assert.strictEqual(tags.length, 4);
  for (const t of [tags[0], tags[2]]) assert.match(t, /src="[^"]*\/logo_3000-982x333\.png"[^>]*srcset="[^"]*logo_3000-982x333\.png 982w, [^"]*logo_3000-300x101\.png 300w, [^"]*logo_3000-768x260\.png 768w"/);
  for (const t of [tags[1], tags[3]]) assert.match(t, /src="[^"]*\/key_3-1\.png"[^>]*srcset="[^"]*key_3-1\.png 951w, [^"]*key_3-1-300x129\.png 300w, [^"]*key_3-1-768x329\.png 768w"/);
  assert.doesNotMatch(tags.join(""), /_jul/);
});

test("every Christmas picture exists and has the same size as the normal one, so the header does not move", () => {
  const pairs = [
    ["logo_jul-982x333.png", "logo_3000-982x333.png"], ["logo_jul-768x260.png", "logo_3000-768x260.png"],
    ["logo_jul-300x101.png", "logo_3000-300x101.png"], ["key_jul.png", "key_3-1.png"],
    ["key_jul-768x329.png", "key_3-1-768x329.png"], ["key_jul-300x129.png", "key_3-1-300x129.png"],
  ];
  for (const [jul, normal] of pairs) {
    assert.ok(fs.existsSync(path.join(logoDir, jul)), jul);
    assert.deepStrictEqual(pngSize(path.join(logoDir, jul)), pngSize(path.join(logoDir, normal)), jul);
  }
  // Each one the page asks for is one of these.
  for (const m of view("navigation", "on").matchAll(/images\/logo\/((?:logo|key)_jul[^" ,]*\.png)/g)) {
    assert.ok(fs.existsSync(path.join(logoDir, m[1])), m[1]);
  }
});

// ── christmas.css: snow that never gets in the way ───────────────────────────
test("snow covers both black headers that navigation.php has", () => {
  const html = view("navigation", "on");
  for (const id of ["f43b260", "54cc628"]) {
    assert.ok(html.includes(`elementor-element-${id} `), `header section ${id} exists`);
    assert.match(css(), new RegExp(`#masthead \\.elementor-element-${id}::after`));
  }
});

test("snow lets every click and tap through and stays under the login menu", () => {
  const c = css();
  assert.match(c, /pointer-events: none;/);
  const snowZ = Number(c.match(/z-index: (\d+);/)[1]);
  const head = fs.readFileSync(path.join(app, "views/frontend/theme/head.php"), "utf8");
  const menuZ = Number(head.match(/\.dropdown-content \{[^}]*z-index: (\d+);/)[1]);
  assert.ok(snowZ < menuZ, `snow ${snowZ} under menu ${menuZ}`);
  assert.doesNotMatch(c, /overflow\s*:\s*hidden/, "would cut off the login menu under the key");
  assert.doesNotMatch(c, /position:\s*fixed/);
});

test("the snow loop has no jump: every layer falls exactly one tile per round", () => {
  const c = css();
  const sizes = c.match(/background-size: ([^;]+);/)[1].split(", ").map((s) => s.split(" ").map(parseFloat));
  const to = c.match(/to\s*\{ background-position: ([^;]+);/)[1].split(", ").map((s) => s.split(" ").map(parseFloat));
  const layers = (c.match(/radial-gradient\(/g) || []).length;
  assert.strictEqual(sizes.length, layers);
  assert.strictEqual(to.length, layers);
  to.forEach(([x, y], i) => {
    assert.strictEqual(x, 0, "no sideways drift");
    assert.strictEqual(y, sizes[i][1], `layer ${i} moves one tile height`);
  });
});

test("people who turn off motion get still snow", () => {
  assert.match(css(), /@media \(prefers-reduced-motion: reduce\) \{\s*#masthead[^{]+\{ animation: none; \}/);
});
