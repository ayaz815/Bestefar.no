// `node --test tests/*.test.js` - the Kryssord player (httpd.www/bestefar-crossword), client
// 28 Dec 2026: "printed for the tables, plus a big-screen version with all the correct words".
// The real data/crossword.js; the game rules have no screen code, so they run here directly.
// tests/support/crosswords.json: 12 crosswords (6-50 words) built from scratch by the
// generator's builder; every one is played from start to finish below.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const www = process.env.PLAYERS_ROOT || path.join(__dirname, "..", "httpd.www");
const dir = path.join(www, "bestefar-crossword");
const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const js = fs.readFileSync(path.join(dir, "data", "crossword.js"), "utf8");
const P = require(path.join(dir, "data", "crossword.js"));
const FIX = require("./support/crosswords.json");

const memory = () => {
  const m = {};
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, keys: () => Object.keys(m), m };
};
const gameOf = (fx) => new P.Game(P.makePuzzle(fx));
const small = FIX[1]; // 8 words
const cellOf = (g, w, i) => w.cells[i];
// a square where an across and a down word cross
const crossing = (g) => {
  for (const w of g.p.words) for (const [r, c] of w.cells) if (g.wordAt(r, c, "across") && g.wordAt(r, c, "down")) return [r, c];
  return null;
};
const typeWord = (g, w, text) => {
  g.goWord(w.index);
  g.r = w.cells[0][0];
  g.c = w.cells[0][1];
  g.dir = w.direction;
  for (const ch of text) g.type(ch);
};

// ── the puzzle ─────────────────────────────────────────────────────────────

test("makePuzzle: grid at its real size, words in clue order (across before down), numbers on the start squares", () => {
  for (const fx of FIX) {
    const p = P.makePuzzle(fx);
    assert.deepStrictEqual([p.rows, p.cols], [fx.rows, fx.cols]);
    assert.strictEqual(p.words.length, fx.placedWords.length, fx.quizName);
    p.words.forEach((w, i) => {
      assert.strictEqual(w.index, i);
      if (i) assert.ok(p.words[i - 1].number < w.number || (p.words[i - 1].number === w.number && w.direction === "down"));
      assert.strictEqual(p.numbers[`${w.row},${w.col}`], w.number);
      w.cells.forEach(([r, c], k) => assert.strictEqual(p.grid[r][c], w.letters[k]));
    });
  }
});

test("makePuzzle: an old saved crossword (15x15, '' squares, real size in gridSize) opens at its real size, without empty white squares", () => {
  const fx = FIX[0];
  const grid = Array.from({ length: 15 }, (_, r) => Array.from({ length: 15 }, (_, c) => fx.grid[r]?.[c] ?? (r < 10 && c < 10 ? "" : null)));
  const p = P.makePuzzle({ quizName: "Gammel", grid, gridSize: 10, placedWords: fx.placedWords });
  assert.deepStrictEqual([p.rows, p.cols], [10, 10]);
  assert.ok(p.grid.flat().every((ch) => ch === null || /^\p{L}$/u.test(ch)));
  // a letter in no word (old template leftovers) shows as empty space
  const g2 = fx.grid.map((l) => [...l]);
  const free = g2.findIndex((l) => l.includes(null));
  g2[free][g2[free].indexOf(null)] = "Q";
  assert.ok(!P.makePuzzle({ grid: g2, placedWords: fx.placedWords }).grid.flat().includes("Q"));
});

test("makePuzzle: a word that does not match its grid is left out (never shown wrong); bad data gives an empty puzzle", () => {
  const fx = FIX[0];
  const words = fx.placedWords.map((w, i) => (i === 0 ? { ...w, word: "ZZ" + w.word.slice(2) } : w));
  assert.strictEqual(P.makePuzzle({ ...fx, placedWords: words }).words.length, fx.placedWords.length - 1);
  assert.strictEqual(P.makePuzzle({}).words.length, 0);
  assert.strictEqual(P.makePuzzle({ grid: "x", placedWords: [{ word: "AB", row: 0, col: 0, direction: "up", number: 1 }] }).words.length, 0);
});

// ── playing ────────────────────────────────────────────────────────────────

test("start: the cursor is on the first clue's first square", () => {
  const g = gameOf(small);
  const w = g.p.words[0];
  assert.deepStrictEqual([g.r, g.c, g.dir], [w.row, w.col, w.direction]);
});

test("tap: another square moves there (direction follows the word there); the same square again turns the direction", () => {
  const g = gameOf(FIX[5]);
  const [r, c] = crossing(g);
  g.select(r, c);
  const first = g.dir;
  g.select(r, c);
  assert.notStrictEqual(g.dir, first, "turned");
  g.select(r, c);
  assert.strictEqual(g.dir, first, "and back");
  // a square with only a down word: direction becomes down
  const downOnly = g.p.words.find((w) => w.direction === "down" && w.cells.some(([rr, cc]) => !g.wordAt(rr, cc, "across")));
  const sq = downOnly.cells.find(([rr, cc]) => !g.wordAt(rr, cc, "across"));
  g.dir = "across";
  g.select(sq[0], sq[1]);
  assert.strictEqual(g.dir, "down");
  // a gap is not a square
  const gap = (() => { for (let rr = 0; rr < g.p.rows; rr++) for (let cc = 0; cc < g.p.cols; cc++) if (!g.p.grid[rr][cc]) return [rr, cc]; })();
  assert.strictEqual(g.select(gap[0], gap[1]), false);
  assert.deepStrictEqual([g.r, g.c], sq);
});

test("typing fills the square and moves on inside the word, stays on the last square; lowercase and æøå become capitals; digits ignored", () => {
  const g = gameOf(small);
  const w = g.p.words[0];
  for (const ch of w.word.toLowerCase()) assert.strictEqual(g.type(ch), true);
  assert.deepStrictEqual(w.cells.map(([r, c]) => g.entries[r][c]).join(""), w.word);
  assert.deepStrictEqual([g.r, g.c], w.cells[w.cells.length - 1], "stays at the end");
  assert.strictEqual(g.type("7"), false);
  assert.strictEqual(g.type("!"), false);
  g.type("å");
  assert.strictEqual(g.entries[g.r][g.c], "Å");
});

test("REGRESSION (old bug): a letter could not be typed over another one; now it replaces it", () => {
  const g = gameOf(small);
  g.type("X");
  g.goWord(0);
  g.r = g.p.words[0].row;
  g.c = g.p.words[0].col;
  g.type("Y");
  assert.strictEqual(g.entries[g.p.words[0].row][g.p.words[0].col], "Y");
});

test("Backspace: clears this square; on an empty square it goes back one and clears that; stays at the word start", () => {
  const g = gameOf(small);
  const w = g.p.words[0];
  g.type("A");
  g.type("B");
  const [r1, c1] = w.cells[2];
  assert.deepStrictEqual([g.r, g.c], [r1, c1]);
  g.back(); // square 3 is empty -> back to square 2, clear it
  assert.deepStrictEqual([g.r, g.c], w.cells[1]);
  assert.strictEqual(g.entries[w.cells[1][0]][w.cells[1][1]], "");
  g.back();
  assert.deepStrictEqual([g.r, g.c], w.cells[0]);
  assert.strictEqual(g.entries[w.cells[0][0]][w.cells[0][1]], "");
  g.back();
  assert.deepStrictEqual([g.r, g.c], w.cells[0], "stays at the start");
  g.type("Q");
  g.r = w.cells[0][0];
  g.c = w.cells[0][1];
  g.del();
  assert.strictEqual(g.entries[w.cells[0][0]][w.cells[0][1]], "", "Delete clears");
});

test("arrows: across the direction they first turn it (where a word goes that way); then move over gaps; stop at the edge", () => {
  const g = gameOf(FIX[5]);
  const [r, c] = crossing(g);
  g.r = r;
  g.c = c;
  g.dir = "across";
  g.move(1, 0);
  assert.deepStrictEqual([g.r, g.c, g.dir], [r, c, "down"], "turned, not moved");
  g.move(1, 0);
  assert.ok(g.r > r && g.c === c && g.isLetter(g.r, g.c), "moved down");
  // to the far left of the top row, then further left: stays
  for (let i = 0; i < 30; i++) g.move(0, -1);
  const before = [g.r, g.c];
  g.move(0, -1);
  assert.deepStrictEqual([g.r, g.c], before);
  // REGRESSION (old bug): after an arrow the current word must follow the new square
  assert.ok(g.word().cells.some(([rr, cc]) => rr === g.r && cc === g.c));
});

test("Tab / Shift+Tab: every clue in order and round again; lands on the word's first square (write the whole word)", () => {
  const g = gameOf(FIX[6]);
  const n = g.p.words.length;
  const seen = [];
  for (let i = 0; i < n; i++) {
    seen.push(g.word().index);
    g.nextWord(1);
  }
  assert.deepStrictEqual(seen, [...Array(n).keys()]);
  assert.strictEqual(g.word().index, 0, "round");
  g.nextWord(-1);
  assert.strictEqual(g.word().index, n - 1);
  const w = g.p.words[3];
  typeWord(g, w, w.word.slice(0, 2));
  g.goWord(3);
  assert.deepStrictEqual([g.r, g.c], w.cells[0], "the first square, also when some letters are there");
  for (const ch of w.word) g.type(ch); // the whole word typed from there
  assert.strictEqual(w.cells.map(([r, c]) => g.entries[r][c]).join(""), w.word, "REGRESSION (found in the browser): ENGEL came out EENGL");
});

test("Sjekk: right letters marked and locked (cannot be erased by mistake), wrong ones red until changed", () => {
  const g = gameOf(small);
  const w = g.p.words[0];
  const wrong = w.word.slice(0, -1) + (w.word.endsWith("Q") ? "X" : "Q");
  typeWord(g, w, wrong);
  const res = g.check("word");
  assert.deepStrictEqual(res, { right: w.letters.length - 1, wrong: 1, empty: 0 });
  const [lr, lc] = w.cells[w.cells.length - 1];
  assert.strictEqual(g.marks[lr][lc], "wrong");
  assert.strictEqual(g.marks[w.cells[0][0]][w.cells[0][1]], "ok");
  // locked: typing over or backspace keeps a right letter
  g.r = w.cells[0][0];
  g.c = w.cells[0][1];
  g.type("Z");
  assert.strictEqual(g.entries[w.cells[0][0]][w.cells[0][1]], w.letters[0]);
  g.r = w.cells[0][0];
  g.c = w.cells[0][1];
  g.back();
  g.del();
  assert.strictEqual(g.entries[w.cells[0][0]][w.cells[0][1]], w.letters[0]);
  // fixing the red letter clears the red
  g.r = lr;
  g.c = lc;
  g.type(w.letters[w.letters.length - 1]);
  assert.strictEqual(g.marks[lr][lc], "");
  const all = g.check("all");
  assert.strictEqual(all.wrong, 0);
  assert.ok(all.empty > 0);
});

test("Hjelp: show a letter, the word, or everything (shown letters marked); the crossword is then solved", () => {
  const g = gameOf(small);
  assert.strictEqual(g.reveal("letter"), 1);
  const w = g.word();
  assert.strictEqual(g.marks[w.cells[0][0]][w.cells[0][1]], "revealed");
  g.reveal("word");
  assert.ok(w.cells.every(([r, c]) => g.entries[r][c] === g.p.grid[r][c]));
  assert.strictEqual(g.solved(), false);
  g.reveal("all");
  assert.strictEqual(g.solved(), true);
  assert.strictEqual(g.reveal("all"), 0, "nothing more to show");
  g.reset();
  assert.strictEqual(g.progress().filled, 0);
  assert.ok(g.marks.flat().every((m) => m === ""));
});

test(`all ${FIX.length} crosswords (6-50 words) played from scratch by typing every answer: solved, every square filled`, () => {
  for (const fx of FIX) {
    const g = gameOf(fx);
    assert.strictEqual(g.solved(), false);
    for (const w of g.p.words) typeWord(g, w, w.word.toLowerCase());
    assert.strictEqual(g.solved(), true, fx.quizName);
    const prog = g.progress();
    assert.strictEqual(prog.filled, prog.total);
    assert.strictEqual(prog.total, fx.grid.flat().filter(Boolean).length);
    assert.deepStrictEqual(g.check("all"), { right: prog.total, wrong: 0, empty: 0 });
  }
});

test("a player typing with mistakes, fixing them after Sjekk, using Tab between clues: ends solved", () => {
  const g = gameOf(FIX[7]);
  // first pass: every word, with the second letter wrong
  for (let i = 0; i < g.p.words.length; i++) {
    const w = g.word();
    for (let k = 0; k < w.letters.length; k++) g.type(k === 1 ? "Q" : w.letters[k]);
    g.nextWord(1);
  }
  const res = g.check("all");
  assert.ok(res.wrong > 0);
  // fix every red square
  for (let r = 0; r < g.p.rows; r++)
    for (let c = 0; c < g.p.cols; c++)
      if (g.marks[r][c] === "wrong") {
        g.select(r, c);
        g.type(g.p.grid[r][c]);
      }
  assert.strictEqual(g.solved(), true);
});

// ── saved progress ─────────────────────────────────────────────────────────

test("progress is kept in the browser and comes back for the same crossword", () => {
  const store = memory();
  const g = gameOf(small);
  g.type("A");
  g.check("all");
  g.save(store);
  const g2 = gameOf(small);
  assert.strictEqual(g2.restore(store), true);
  assert.deepStrictEqual(g2.entries, g.entries);
  assert.deepStrictEqual(g2.marks, g.marks);
  assert.ok(store.keys()[0].startsWith("bf_kryssord_" + small.id + "_"));
});

test("REGRESSION (old bug): old letters came back on a new layout; progress belongs to one layout only", () => {
  const store = memory();
  const g = gameOf(FIX[2]);
  g.reveal("all");
  g.save(store);
  const other = { ...FIX[3], id: FIX[2].id }; // same crossword id, made again with another layout
  const g2 = gameOf(other);
  assert.strictEqual(g2.restore(store), false);
  assert.strictEqual(g2.progress().filled, 0);
  // preview: no id, keyed on the layout too
  const p1 = new P.Game(P.makePuzzle({ ...FIX[2], id: "" }));
  assert.match(p1.storeKey(), /^bf_kryssord_preview_/);
  assert.notStrictEqual(p1.storeKey(), new P.Game(P.makePuzzle({ ...FIX[3], id: "" })).storeKey());
});

test("damaged saved progress is ignored; a browser without storage still plays", () => {
  const g = gameOf(small);
  const store = memory();
  store.setItem(g.storeKey(), "{nope");
  assert.strictEqual(g.restore(store), false);
  store.setItem(g.storeKey(), JSON.stringify({ e: [["<b>"]], m: [] }));
  assert.strictEqual(g.restore(store), false);
  const rows = g.p.grid.map((l) => l.map((ch) => (ch ? "12" : "")));
  store.setItem(g.storeKey(), JSON.stringify({ e: rows, m: [] }));
  g.restore(store);
  assert.strictEqual(g.progress().filled, 0, "no non-letters");
  const broken = { setItem() { throw new Error("full"); }, getItem() { throw new Error("blocked"); } };
  g.type("A");
  assert.doesNotThrow(() => g.save(broken));
  assert.strictEqual(g.restore(broken), false);
});

// ── big screen ─────────────────────────────────────────────────────────────

test("big screen: answers one word at a time in clue order (a clicker's next/previous), all, or none", () => {
  const g = gameOf(FIX[5]);
  const n = g.p.words.length;
  const all = g.p.grid.flatMap((l, r) => l.map((ch, c) => ch && [r, c]).filter(Boolean));
  assert.ok(all.every(([r, c]) => !g.answerShown(r, c)), "starts empty");
  g.showNext(1);
  const w0 = g.p.words[0];
  assert.ok(w0.cells.every(([r, c]) => g.answerShown(r, c)));
  assert.deepStrictEqual([g.r, g.c, g.dir], [w0.row, w0.col, w0.direction], "the shown word is highlighted");
  assert.ok(all.some(([r, c]) => !g.answerShown(r, c)));
  for (let i = 0; i < n + 5; i++) g.showNext(1);
  assert.strictEqual(g.shown, n, "stops at the last");
  assert.ok(all.every(([r, c]) => g.answerShown(r, c)), "all answers");
  g.showNext(-1);
  assert.strictEqual(g.shown, n - 1);
  for (let i = 0; i < n + 5; i++) g.showNext(-1);
  assert.strictEqual(g.shown, 0);
  assert.deepStrictEqual(g.entries, gameOf(FIX[5]).entries, "the players' own letters are not touched");
});

// ── texts, links, loading ──────────────────────────────────────────────────

test("REGRESSION (old bug): an empty clue showed the answer; now '(mangler ledetråd)' with the word length", () => {
  const p = P.makePuzzle(FIX[2]);
  const w = p.words.find((x) => !x.clue);
  assert.ok(w);
  const line = P.clueLine(w);
  assert.ok(line.includes("(mangler ledetråd)"));
  assert.ok(!line.includes(w.word));
  assert.match(line, new RegExp(`^${w.number} (vannrett|loddrett): .*\\(${w.letters.length}\\)$`));
});

test("REGRESSION (old bug): clue text went into innerHTML (a clue could run script); now only textContent", () => {
  assert.ok(FIX[3].placedWords.some((w) => w.clue.includes("onerror")), "fixture has a hostile clue");
  const assigns = js.match(/innerHTML\s*=\s*[^;]+/g) || [];
  assert.deepStrictEqual(assigns.map((a) => a.replace(/\s+/g, " ")), ['innerHTML = ""', 'innerHTML = ""'], "only emptied");
  assert.ok(!/insertAdjacentHTML|outerHTML|document\.write/.test(js));
  assert.match(js, /t\.textContent = \(w\.clue \|\| "\(mangler ledetråd\)"\)/);
});

test("Preview link: the crossword travels in the link (Æ Ø Å intact); a damaged link reads as nothing", () => {
  const data = { quizName: "Blåbær og ørret", ...FIX[0] };
  const code = P.encodePreview(data);
  assert.match(code, /^[A-Za-z0-9_-]+$/, "safe in a link");
  assert.deepStrictEqual(P.readPreview("#preview=" + code), data);
  assert.deepStrictEqual(P.readPreview("#x=1&preview=" + code), data);
  assert.strictEqual(P.readPreview("#preview=%%%"), null);
  assert.strictEqual(P.readPreview(""), null);
});

test("loading: ?id= reads the published crossword; 404 / network errors give a message; a bad id never asks the server", async () => {
  const calls = [];
  const fetch = (status, body) => (url) => {
    calls.push(url);
    return Promise.resolve({ status, ok: status === 200, json: () => Promise.resolve(body) });
  };
  const id = FIX[0].id;
  const d = await P.loadCrossword({ search: `?id=${id}`, hash: "", fetch: fetch(200, { success: true, data: FIX[0] }) });
  assert.deepStrictEqual(d, FIX[0]);
  assert.strictEqual(calls[0], `${P.API}play/${id}`);
  await assert.rejects(P.loadCrossword({ search: `?id=${id}`, hash: "", fetch: fetch(404, {}) }), { code: "notfound" });
  await assert.rejects(P.loadCrossword({ search: `?id=${id}`, hash: "", fetch: fetch(500, {}) }), { code: "network" });
  await assert.rejects(P.loadCrossword({ search: `?id=${id}`, hash: "", fetch: () => Promise.reject(new Error("offline")) }), { code: "network" });
  const before = calls.length;
  await assert.rejects(P.loadCrossword({ search: "?id=<script>", hash: "", fetch: fetch(200, {}) }), { code: "noid" });
  await assert.rejects(P.loadCrossword({ search: "", hash: "", fetch: fetch(200, {}) }), { code: "noid" });
  assert.strictEqual(calls.length, before);
  for (const code of ["noid", "notfound", "network", "empty"]) assert.ok(P.MESSAGES[code], code);
});

test("REGRESSION (old bug): a failed ?id= load showed whatever old preview was in the browser; the preview only comes from the link", async () => {
  const pre = P.encodePreview(FIX[1]);
  const fromLink = await P.loadCrossword({ search: "", hash: "#preview=" + pre, fetch: () => assert.fail("no server call for a preview") });
  assert.deepStrictEqual(fromLink, FIX[1]);
  assert.ok(!/localStorage\.getItem\(["']im_crossword_json/.test(js) && !/im_crossword_json/.test(js));
});

test("API address: always api.bestefar.no on the real site; only a localhost test server may point ?api= at a local backend", () => {
  assert.strictEqual(P.apiBase("bestefar.no", "?api=http://localhost:8000/api/crossword/"), P.API);
  assert.strictEqual(P.apiBase("evil.example", "?api=http://localhost:8000/api/crossword/"), P.API);
  assert.strictEqual(P.apiBase("localhost", "?api=http://localhost:8000/api/crossword"), "http://localhost:8000/api/crossword/");
  assert.strictEqual(P.apiBase("localhost", "?api=https://evil.example/api/"), P.API, "a local page cannot be sent to another site");
  assert.strictEqual(P.apiBase("127.0.0.1", ""), P.API);
  assert.match(js, /win\.open\(api \+ "pdf\/" \+ encodeURIComponent\(game\.p\.id\)/);
});

test("square size: fills the space, 18-64 px; 'Større' gives at least 44 px (finger size) on small screens", () => {
  assert.strictEqual(P.cellSize(390, 400, 15, 15, false), 26);
  assert.strictEqual(P.cellSize(390, 400, 15, 15, true), 44);
  assert.strictEqual(P.cellSize(2000, 2000, 8, 8, false), 64);
  assert.strictEqual(P.cellSize(100, 100, 25, 25, false), 18);
});

// ── the page ───────────────────────────────────────────────────────────────

test("page: own keyboard with Æ Ø Å and all letters, Sjekk/Hjelp, Storskjerm with next/previous/all, Skriv ut, back to the list", () => {
  for (const ch of "QWERTYUIOPÅASDFGHJKLØÆZXCVBNM") assert.match(html, new RegExp(`data-key="${ch}"`), ch);
  assert.match(html, /data-key="back"/);
  const acts = [...html.matchAll(/data-act="([^"]+)"/g)].map((m) => m[1]);
  for (const a of ["check-word", "check-all", "show-letter", "show-word", "show-all", "reset-ask", "reset-yes", "reset-no", "big", "big-close", "next-answer", "prev-answer", "all-answers", "hide-answers", "print", "back", "full", "dir", "clues", "zoom", "solved-close"]) {
    assert.ok(acts.includes(a), `button ${a}`);
  }
  // every button on the page has its action in the script
  for (const a of new Set(acts)) assert.ok(js.includes(`"${a}": function`) || js.includes(`${a}: function`), `action ${a} in crossword.js`);
  assert.match(html, /<script src="\.\/data\/crossword\.js\?v=\d{8}"><\/script>/);
  assert.strictEqual(P.CATALOG_URL, "/home/sporreleker");
});

test("page: no timer (elderly players), the keyboard only on touch screens, colour plus a sign for right/wrong/shown; letters never machine-translated", () => {
  assert.match(html, /id="cw-grid"[^>]*translate="no"/);
  assert.match(html, /id="cw-keys"[^>]*translate="no"/);
  assert.ok(!/setInterval|timer|tidtaker/i.test(js));
  assert.match(html, /\.touch \.cw-keys \{ display: block; \}/);
  assert.match(html, /\.cw-wrong::after/);
  assert.match(html, /\.cw-ok::after \{ content: "✓"/);
  assert.match(html, /\.cw-revealed::after/);
  assert.match(js, /\(hover: none\) and \(pointer: coarse\)/, "same touch test as the quiz list");
});
