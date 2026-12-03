// `node --test tests/*.test.js` - client corrections of 3 Dec 2026 ("Some need for corrections.pdf"),
// ACCESS_CONTROL_PLAN.md "Client corrections (3 Dec 2026)" items 1-4.
// PLAYERS_ROOT can point at an older copy of httpd.www to prove the tests catch the old files.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");

const root = process.env.PLAYERS_ROOT || path.join(__dirname, "..", "httpd.www");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const exists = (p) => fs.existsSync(path.join(root, p));

// The CSS rules for `selector` inside a <style>/css text, optionally only inside an @media block.
const rule = (css, selector, media) => {
  let scope = css;
  if (media) {
    const at = css.indexOf(media);
    if (at < 0) return "";
    let depth = 0, i = css.indexOf("{", at);
    const start = i;
    for (; i < css.length; i++) {
      if (css[i] === "{") depth++;
      if (css[i] === "}" && --depth === 0) break;
    }
    scope = css.slice(start + 1, i);
  }
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = [...scope.matchAll(new RegExp(`(?:^|[}\\s,])${esc}\\s*\\{([^}]*)\\}`, "g"))];
  return m.map((x) => x[1]).join(";");
};
const prop = (decls, name) => {
  const m = [...decls.matchAll(new RegExp(`(?:^|[;{\\s])${name}\\s*:\\s*([^;]+)`, "g"))];
  return m.length ? m[m.length - 1][1].replace(/!important/, "").trim() : null;
};

// ── 1. Admin customer window: no PHP warning for the amplifier answer ─────────

const modal = read("application/views/admin/modals/user_details.php");
const amplifierLine = modal.split("\n").find((l) => /amplifier_speakers/.test(l) && /col-md-8/.test(l)) || "";
// Renders just that line in PHP with a customer row ($user) and turns every warning into a failure.
const renderAmplifier = (user) =>
  execFileSync("php", ["-r", `
    set_error_handler(function ($no, $msg) { fwrite(STDERR, "PHP WARNING: $msg"); exit(3); });
    $user = (object) json_decode(file_get_contents('php://stdin'), true);
    eval('?>' . base64_decode('${Buffer.from(amplifierLine).toString("base64")}'));`], { input: JSON.stringify(user), encoding: "utf8" }).trim();

test("1. customer without the amplifier column (live database today): '-', no PHP warning", () => {
  assert.ok(amplifierLine, "amplifier line found");
  assert.match(renderAmplifier({ fname: "Per Olav" }), />\s*-\s*<\/div>/);
});

test("1. customer registered before the question (NULL / empty): '-'", () => {
  assert.match(renderAmplifier({ amplifier_speakers: null }), />\s*-\s*<\/div>/);
  assert.match(renderAmplifier({ amplifier_speakers: "" }), />\s*-\s*<\/div>/);
});

test("1. regression: a real answer is still shown, and HTML in it is escaped", () => {
  assert.match(renderAmplifier({ amplifier_speakers: "Yes" }), />Yes\s*<\/div>/);
  assert.match(renderAmplifier({ amplifier_speakers: "No" }), />No\s*<\/div>/);
  assert.match(renderAmplifier({ amplifier_speakers: "<b>x</b>" }), /&lt;b&gt;x&lt;\/b&gt;/);
});

// ── 2. Registration form: more space under "Send inn" ─────────────────────────

const register = read("application/views/frontend/register.php");

test("2. registration form has room under the Send inn button", () => {
  const pad = parseInt(prop(rule(register, "#register_form"), "padding-bottom") || "0", 10);
  assert.ok(pad >= 20, `padding-bottom ${pad}px`);
});

test("2. regression: the Send inn button is unchanged", () => {
  assert.match(register, /<input type="submit" class="register_btn" name="register"/);
  assert.match(rule(register, ".register_btn"), /send-btn\.png/);
});

// ── 3. Order form: spacing like the registration form, date centred, Bestill ──

const order = read("application/views/frontend/bestilling.php");
const PHONE = "@media only screen and (max-width: 900px)";

test("3. phone: no extra space above the labels and under two-field rows (like the registration form)", () => {
  assert.strictEqual(prop(rule(order, ".order-form .lh", PHONE), "padding-top"), "0");
  assert.strictEqual(prop(rule(order, ".order-form .half", PHONE), "margin-bottom"), "0");
  assert.strictEqual(prop(rule(order, ".order-form .mg_btm", PHONE), "margin-bottom"), "5px");
});

test("3. less space under the headings and after the last plan choice", () => {
  const h3 = prop(rule(order, ".order-form h3"), "margin");
  assert.ok(parseInt(h3.split(/\s+/)[2], 10) <= 5, `h3 margin ${h3}`);
  assert.strictEqual(prop(rule(order, ".order-form .order-plan:last-child"), "margin-bottom"), "0");
});

test("3. the date sits in the middle of its field, both ways", () => {
  const input = rule(order, '.order-form input[type="date"]');
  const value = rule(order, '.order-form input[type="date"]::-webkit-date-and-time-value');
  assert.strictEqual(prop(input, "text-align"), "center");
  assert.strictEqual(prop(value, "text-align"), "center");
  assert.strictEqual(prop(input, "line-height"), "20px");
});

test("3. regression: the 26 Nov iPhone date-width fix is kept", () => {
  const input = rule(order, '.order-form input[type="date"]');
  for (const [k, v] of [["-webkit-appearance", "none"], ["width", "100%"], ["min-width", "0"], ["max-width", "100%"]]) {
    assert.strictEqual(prop(input, k), v, k);
  }
});

test("3. more space above Bestill, and Bestill in Agency FB like Send inn", () => {
  assert.match(order, /<div class="row mg_btm order-submit">[\s\S]{0,120}<button type="submit" class="order-btn">Bestill<\/button>/);
  assert.ok(parseInt(prop(rule(order, ".order-form .order-submit"), "padding-top"), 10) >= 15);
  assert.match(prop(rule(order, ".order-form .order-btn"), "font-family"), /^agency_fbregular\b/);
});

test("3. regression: quiz pickers (no quiz twice) and the order fields are untouched", () => {
  assert.match(order, /function noTwice\(\)/);
  for (const name of ["plan", "shows\\[\\]", "start_date", "comment"]) {
    assert.match(order, new RegExp(`name="${name}"`), name);
  }
});

// ── 4. AudioQuiz player: same top bar on title and question screens, catalog ↑ ──

const titleScreen = read("bestefar-audio/index.html");
const questionScreen = read("bestefar-audio/data/screens/show.html");
const topCss = exists("bestefar-audio/data/player-top.css") ? read("bestefar-audio/data/player-top.css") : "";
const script = read("bestefar-audio/data/script.js");

test("4. title and question screens use the same top bar, which can't be squeezed", () => {
  assert.match(titleScreen, /href="\.\/data\/player-top\.css\?v=\d+"/);
  assert.match(questionScreen, /href="\.\.\/player-top\.css\?v=\d+"/);
  assert.match(titleScreen, /<div class="aq-top bg-\[#FFC000\]">\s*<div class="h-10"><\/div>/, "40 px row like the 1. Melodi line");
  assert.match(questionScreen, /<div class="aq-top">/);
  const bar = rule(topCss, ".aq-top");
  assert.strictEqual(prop(bar, "flex-shrink"), "0");
  assert.strictEqual(prop(bar, "padding-top"), "calc(2% + env(safe-area-inset-top, 0px))");
  assert.strictEqual(prop(bar, "padding-bottom"), "2%");
});

test("4. the old title bar that shrank to 15-25 px is gone; the question screen's old 2% padding is the shared one", () => {
  assert.doesNotMatch(titleScreen, /class="h-12 flex justify-between items-center px-\[5%\] bg-\[#FFC000\]/);
  assert.doesNotMatch(questionScreen, /<div class="relative py-\[2%\]">/);
});

test("4. catalog button (↑) top left on both screens, above the fullscreen strip and the tap zones", () => {
  for (const [name, html] of [["title", titleScreen], ["question", questionScreen]]) {
    assert.match(html, /<button type="button" class="aq-catalog-btn" aria-label="Til quiz-katalogen"[^>]*onclick="aqGoToCatalog\(event\)">\s*<svg/, name);
  }
  const btn = rule(topCss, ".aq-catalog-btn");
  assert.ok(Number(prop(btn, "z-index")) > 100, "above setupDoubleTapListeners' z-index 100 strip");
  assert.strictEqual(prop(btn, "height"), "50px", "same 50 px row as the list icon");
  assert.ok(parseInt(prop(rule(topCss, ".aq-catalog-btn svg"), "width"), 10) < 28, "a little smaller than the 28 px list icon");
});

test("4. regression: the melody-list icon (top right) still opens the list", () => {
  assert.match(questionScreen, /id="rightTopNav"[\s\S]{0,300}onclick="navigateToScreen\('\.\/screen18\.html'\)"[\s\S]{0,80}list-icon\.png/);
});

// Runs aqGoToCatalog from script.js in a sandbox with a fake window.
const catalogFn = script.match(/const AQ_CATALOG_URL = [^\n]+\nfunction aqGoToCatalog\(event\) \{[\s\S]*?\n\}\n/)?.[0] || "";
const runCatalog = ({ topThrows = false } = {}) => {
  const top = { location: { href: "player.html" } };
  const self = { location: { href: "index.html" } };
  const window = {
    get top() { if (topThrows) throw new Error("cross-origin"); return top; },
    location: self.location,
  };
  const event = { prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
  vm.runInNewContext(catalogFn + "\naqGoToCatalog(event);", { window, event });
  return { top: top.location.href, self: self.location.href, event };
};

test("4. ↑ sends the whole player (top window, not the screen frame) to the quiz catalog", () => {
  assert.ok(catalogFn, "aqGoToCatalog found in script.js");
  const r = runCatalog();
  assert.strictEqual(r.top, "/home/sporreleker");
  assert.strictEqual(r.self, "index.html", "the screen frame itself does not navigate");
  assert.ok(r.event.stopped && r.event.prevented, "the tap doesn't also reach the previous/next zones");
});

test("4. ↑ still works if the top window can't be reached", () => {
  assert.strictEqual(runCatalog({ topThrows: true }).self, "/home/sporreleker");
});
