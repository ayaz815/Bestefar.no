// `node --test tests/*.test.js` - the Kryssord player's screen (httpd.www/bestefar-crossword):
// the real data/crossword.js start() on the small fake DOM (tests/support/fake_dom.js), with the
// few extra things this page uses. Buttons, keys, the clue list, big screen, the solved message.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { makeWindow } = require("./support/fake_dom.js");

const www = process.env.PLAYERS_ROOT || path.join(__dirname, "..", "httpd.www");
const html = fs.readFileSync(path.join(www, "bestefar-crossword", "index.html"), "utf8");
const P = require(path.join(www, "bestefar-crossword", "data", "crossword.js"));
const FIX = require("./support/crosswords.json");
const tick = () => new Promise((r) => setImmediate(r));
const memory = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; };

async function open(fx = FIX[1], { touch = false, store = memory(), id = false } = {}) {
  const fetched = [];
  const win = makeWindow(html, { fetch: (u) => { fetched.push(u); return Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ data: fx }) }); }, localStorage: store });
  const doc = win.document;
  const proto = Object.getPrototypeOf(doc.createElement("div"));
  if (!Object.getOwnPropertyDescriptor(proto, "lastChild")) Object.defineProperty(proto, "lastChild", { get() { return this.children[this.children.length - 1]; } });
  doc.els["cw-app"].style.setProperty = function (k, v) { this[k] = v; };
  win.matchMedia = (q) => ({ matches: touch && /pointer: coarse/.test(q) });
  win.location.hostname = "bestefar.no";
  win.location.hash = id ? "" : "#preview=" + P.encodePreview({ ...fx, id: undefined }); // the generator sends no id
  win.location.search = id ? `?id=${fx.id}` : "";
  win.open = (...a) => (win.opened = a);
  P.start(win);
  await tick();
  await tick();
  const $ = (i) => doc.getElementById(i);
  const app = $("cw-app");
  const btn = (attr, value) => { const b = doc.createElement("button"); b.setAttribute(attr, value); return b; };
  return {
    win, doc, $, app, fetched, store,
    act: (name) => app.dispatch("click", { target: btn("data-act", name) }),
    menu: (id) => app.dispatch("click", { target: btn("data-menu", id) }),
    key: (key, extra = {}) => doc.dispatch("keydown", { key, ...extra }),
    tapKey: (k) => app.dispatch("click", { target: btn("data-key", k) }),
    cells: () => $("cw-grid").children.filter((c) => c.classList.contains("cw-cell") && !c.classList.contains("cw-gap")),
    cellAt: (r, c) => $("cw-grid").children.find((el) => el.getAttribute("data-r") === String(r) && el.getAttribute("data-c") === String(c)),
    clues: (dir) => $(`cw-list-${dir}`).children.map((li) => li.children[0]),
  };
}
const letter = (el) => el.lastChild.textContent;

test("opens the generator's Preview from the link: name, grid at its size, both clue lists, no Skriv ut / back for a preview", async () => {
  const s = await open(FIX[1]);
  assert.ok(s.app.classList.contains("ready"));
  assert.strictEqual(s.$("cw-name").textContent, FIX[1].quizName);
  assert.strictEqual(s.$("cw-grid").children.length, FIX[1].rows * FIX[1].cols);
  assert.strictEqual(s.cells().length, FIX[1].grid.flat().filter(Boolean).length);
  assert.strictEqual(s.clues("across").length + s.clues("down").length, FIX[1].placedWords.length);
  assert.strictEqual(s.$("cw-print").hidden, true);
  assert.strictEqual(s.$("cw-back").hidden, true);
  assert.deepStrictEqual(s.fetched, [], "no server call for a preview");
  assert.match(s.doc.title, /Kryssord - Bestefar\.no$/);
});

test("a published crossword (?id=): read from the server; Skriv ut opens its print-out", async () => {
  const s = await open(FIX[2], { id: true });
  assert.deepStrictEqual(s.fetched, [`${P.API}play/${FIX[2].id}`]);
  assert.strictEqual(s.$("cw-print").hidden, false);
  s.act("print");
  assert.deepStrictEqual(s.win.opened, [`${P.API}pdf/${FIX[2].id}`, "_blank", "noopener"]);
});

test("PC keyboard: letters fill the current word, the clue above the grid follows, Tab = next clue", async () => {
  const s = await open(FIX[1]);
  const g = P.makePuzzle(FIX[1]);
  const w = g.words[0];
  assert.strictEqual(s.$("cw-clue-text").textContent, P.clueLine(w));
  for (const ch of w.word.toLowerCase()) s.key(ch);
  assert.strictEqual(w.cells.map(([r, c]) => letter(s.cellAt(r, c))).join(""), w.word);
  s.key("Tab");
  assert.strictEqual(s.$("cw-clue-text").textContent, P.clueLine(g.words[1]));
  assert.ok(s.clues(g.words[1].direction).some((b) => b.classList.contains("cw-on")), "the clue is highlighted in the list");
  assert.match(s.$("cw-progress").textContent, new RegExp(`^${w.letters.length} av \\d+ ruter$`));
});

test("tapping a square selects it (the cursor square and its word are marked); tapping a clue goes to its word", async () => {
  const s = await open(FIX[5]);
  const g = P.makePuzzle(FIX[5]);
  const w = g.words[3];
  s.app.dispatch("click", { target: s.cellAt(w.cells[1][0], w.cells[1][1]) });
  assert.ok(s.cellAt(w.cells[1][0], w.cells[1][1]).classList.contains("cw-cur"));
  const clue = s.clues(g.words[5].direction).find((b) => b.getAttribute("data-i") === "5");
  s.app.dispatch("click", { target: clue });
  const w5 = g.words[5];
  assert.ok(s.cellAt(w5.row, w5.col).classList.contains("cw-cur"));
  assert.ok(w5.cells.slice(1).every(([r, c]) => s.cellAt(r, c).classList.contains("cw-word")));
});

test("Sjekk shows how many letters are wrong; Hjelp fills in; the solved message shows once", async () => {
  const s = await open(FIX[1]);
  s.key("Q");
  s.act("check-word");
  assert.match(s.$("cw-say").textContent, /feil|riktig/);
  s.act("show-all");
  assert.strictEqual(s.$("cw-solved").hidden, false, "solved");
  s.act("solved-close");
  assert.strictEqual(s.$("cw-solved").hidden, true);
  // REGRESSION (found in the browser 30 Dec 2026): every button press afterwards showed it again
  s.menu("cw-menu-help");
  s.act("reset-ask");
  assert.strictEqual(s.$("cw-solved").hidden, true);
  assert.strictEqual(s.$("cw-reset-ask").hidden, false, "the 'Tømme alle rutene?' question stays open");
  s.act("check-all");
  assert.strictEqual(s.$("cw-solved").hidden, true);
  s.act("reset-yes");
  assert.ok(s.cells().every((c) => letter(c) === ""), "emptied");
  s.act("show-all");
  assert.strictEqual(s.$("cw-solved").hidden, false, "solved again after starting over");
});

test("progress comes back when the page is opened again (same crossword); the solved message too", async () => {
  const store = memory();
  const s = await open(FIX[1], { store });
  s.key("A");
  const again = await open(FIX[1], { store });
  assert.strictEqual(letter(again.cells()[0]), "A");
  again.act("show-all");
  const third = await open(FIX[1], { store });
  assert.strictEqual(third.$("cw-solved").hidden, false);
});

test("big screen: the players' letters hidden, answers word by word with the clicker keys, all, none; Escape leaves", async () => {
  const s = await open(FIX[5]);
  const g = P.makePuzzle(FIX[5]);
  s.key("Z");
  s.act("big");
  assert.ok(s.app.classList.contains("big"));
  assert.ok(s.cells().every((c) => letter(c) === ""), "empty grid for the room");
  for (const k of ["ArrowRight", " ", "PageDown"]) s.key(k);
  assert.match(s.$("cw-shown").textContent, /^3 av \d+ svar vist$/);
  for (const w of g.words.slice(0, 3)) assert.strictEqual(w.cells.map(([r, c]) => letter(s.cellAt(r, c))).join(""), w.word);
  s.key("ArrowLeft");
  assert.match(s.$("cw-shown").textContent, /^2 av/);
  s.act("all-answers");
  assert.ok(s.cells().every((c) => letter(c) !== ""));
  s.act("hide-answers");
  assert.ok(s.cells().every((c) => letter(c) === ""));
  s.key("Escape");
  assert.ok(!s.app.classList.contains("big"));
  assert.strictEqual(letter(s.cellAt(g.words[0].row, g.words[0].col)), "Z", "the player's own letter is back");
});

test("phones/iPads: own keyboard, the clue list as a sheet (a tapped clue closes it), 'Større' for small squares", async () => {
  const s = await open(FIX[10], { touch: true }); // 44 words, 20 x 21
  assert.ok(s.app.classList.contains("touch"));
  assert.strictEqual(s.$("cw-clues-sheet").hidden, true);
  assert.strictEqual(s.$("cw-zoom").hidden, false, "small squares: Større offered");
  s.act("clues");
  assert.strictEqual(s.$("cw-clues-sheet").hidden, false);
  s.app.dispatch("click", { target: s.clues("down")[0] });
  assert.strictEqual(s.$("cw-clues-sheet").hidden, true);
  const g = P.makePuzzle(FIX[10]);
  const w = g.words.find((x) => x.direction === "down");
  s.tapKey(w.letters[0]);
  s.tapKey("Å");
  s.tapKey("back");
  assert.strictEqual(letter(s.cellAt(w.cells[0][0], w.cells[0][1])), w.letters[0]);
  assert.strictEqual(letter(s.cellAt(w.cells[1][0], w.cells[1][1])), "");
  s.act("zoom");
  assert.strictEqual(s.$("cw-zoom").textContent, "Hele");
  assert.strictEqual(s.app.style["--cell"], "44px");
});

test("a PC: the clue list is a column (never hidden), no own keyboard", async () => {
  const s = await open(FIX[1]);
  assert.ok(!s.app.classList.contains("touch"));
  assert.strictEqual(s.$("cw-clues-sheet").hidden, false);
  s.menu("cw-menu-check");
  s.act("reset-no");
  assert.strictEqual(s.$("cw-clues-sheet").hidden, false);
});

test("messages: a missing crossword, an unpublished one, no network", async () => {
  for (const [status, code] of [[404, "notfound"], [500, "network"]]) {
    const win = makeWindow(html, { fetch: () => Promise.resolve({ status, ok: false }), localStorage: memory() });
    Object.assign(win.location, { hash: "", search: `?id=${FIX[0].id}`, hostname: "bestefar.no" });
    win.matchMedia = () => ({ matches: false });
    P.start(win);
    await tick();
    await tick();
    assert.strictEqual(win.document.getElementById("cw-message").textContent, P.MESSAGES[code]);
  }
  const win = makeWindow(html, { fetch: () => assert.fail("no call"), localStorage: memory() });
  Object.assign(win.location, { hash: "", search: "", hostname: "bestefar.no" });
  win.matchMedia = () => ({ matches: false });
  P.start(win);
  await tick();
  assert.strictEqual(win.document.getElementById("cw-message").textContent, P.MESSAGES.noid);
});
