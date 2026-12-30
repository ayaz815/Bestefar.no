// Kryssord player (client 28 Dec 2026: Kryssord "an option in all catalogs; printed for the tables,
// plus a big-screen version with all the correct words"). Opened as:
//   index.html?id=<id>            a published crossword (bestefar.no list)
//   index.html#preview=<data>     the generator's Preview / Play (the crossword travels in the
//                                 link itself, so an old copy can never be shown by mistake)
// Two parts: Game (the rules: cursor, typing, check, reveal, saving progress; no screen code,
// tested in tests/kryssord-player.test.js) and the screen (start(), below).
(function (root) {
  "use strict";

  var API = "https://api.bestefar.no/api/crossword/";
  var CATALOG_URL = "/home/sporreleker";
  var STORE_PREFIX = "bf_kryssord_";
  var MESSAGES = {
    noid: "Fant ikke kryssordet. Gå tilbake til listen og prøv igjen.",
    notfound: "Dette kryssordet er ikke publisert.",
    network: "Kunne ikke hente kryssordet. Sjekk nettet og prøv igjen.",
    empty: "Kryssordet har ingen ord ennå.",
  };
  var DIR_LABEL = { across: "Vannrett", down: "Loddrett" };
  var LETTER = /^[A-Za-zÀ-ÖØ-öø-ÿĀ-ſ]$/;
  try {
    LETTER = new RegExp("^\\p{L}$", "u");
  } catch (e) {
    /* old browser: the Latin letters above */
  }

  function upper(s) {
    s = String(s == null ? "" : s);
    if (s.normalize) s = s.normalize("NFC");
    return s.toLocaleUpperCase ? s.toLocaleUpperCase("nb-NO") : s.toUpperCase();
  }
  function chars(s) {
    return Array.from ? Array.from(s) : String(s).split("");
  }

  // ── the puzzle ────────────────────────────────────────────────────────────

  // Saved crossword -> grid at its real size + the words (a word that does not match the grid
  // is left out rather than shown wrong). Old saves: 15x15 grid, size in gridSize.
  function makePuzzle(data) {
    data = data || {};
    var raw = Array.isArray(data.grid) ? data.grid : [];
    var rows = raw.length;
    var cols = raw[0] ? raw[0].length : 0;
    if (data.rows > 0 && data.cols > 0) {
      rows = Math.min(rows, data.rows);
      cols = Math.min(cols, data.cols);
    } else if (typeof data.gridSize === "number" && data.gridSize > 0) {
      rows = Math.min(rows, data.gridSize);
      cols = Math.min(cols, data.gridSize);
    }
    var grid = [];
    for (var r = 0; r < rows; r++) {
      grid.push([]);
      for (var c = 0; c < cols; c++) {
        var ch = raw[r] && raw[r][c];
        grid[r].push(ch ? upper(ch) : null);
      }
    }
    var words = [];
    (data.placedWords || []).forEach(function (p) {
      var letters = chars(upper(p.word || ""));
      var cells = [];
      var ok = letters.length >= 2 && (p.direction === "across" || p.direction === "down");
      for (var i = 0; ok && i < letters.length; i++) {
        var rr = p.row + (p.direction === "down" ? i : 0);
        var cc = p.col + (p.direction === "across" ? i : 0);
        if (!grid[rr] || grid[rr][cc] !== letters[i]) ok = false;
        else cells.push([rr, cc]);
      }
      if (ok) words.push({ number: p.number, direction: p.direction, word: letters.join(""), letters: letters, clue: String(p.clue || "").trim(), row: p.row, col: p.col, cells: cells });
    });
    words.sort(function (a, b) {
      return a.number - b.number || (a.direction === "across" ? -1 : 1);
    });
    words.forEach(function (w, i) {
      w.index = i;
    });
    var cellWords = {};
    words.forEach(function (w) {
      w.cells.forEach(function (rc) {
        var k = rc[0] + "," + rc[1];
        (cellWords[k] = cellWords[k] || {})[w.direction] = w;
      });
    });
    // squares that are in no word show as empty space
    for (r = 0; r < rows; r++) for (c = 0; c < cols; c++) if (grid[r][c] && !cellWords[r + "," + c]) grid[r][c] = null;
    var numbers = {};
    words.forEach(function (w) {
      numbers[w.row + "," + w.col] = w.number;
    });
    var flat = grid
      .map(function (line) {
        return line
          .map(function (ch) {
            return ch || ".";
          })
          .join("");
      })
      .join("/");
    return {
      id: data.id || "",
      name: data.quizName || "Kryssord",
      updatedAt: data.updatedAt || "",
      rows: rows,
      cols: cols,
      grid: grid,
      words: words,
      cellWords: cellWords,
      numbers: numbers,
      sig: hash(flat),
    };
  }

  // Short fingerprint of the layout: saved progress belongs to one layout only (a crossword
  // made again in the generator must not get the old letters).
  function hash(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  // ── the game ──────────────────────────────────────────────────────────────

  function Game(puzzle) {
    this.p = puzzle;
    this.entries = puzzle.grid.map(function (line) {
      return line.map(function () {
        return "";
      });
    });
    this.marks = puzzle.grid.map(function (line) {
      return line.map(function () {
        return "";
      });
    });
    this.dir = "across";
    this.r = 0;
    this.c = 0;
    this.shown = 0; // big screen: answers shown one word at a time, in clue order
    if (puzzle.words.length) this.goWord(0);
  }

  Game.prototype.isLetter = function (r, c) {
    return !!(this.p.grid[r] && this.p.grid[r][c]);
  };
  Game.prototype.wordAt = function (r, c, dir) {
    var w = this.p.cellWords[r + "," + c];
    return (w && w[dir]) || null;
  };
  Game.prototype.word = function () {
    return this.wordAt(this.r, this.c, this.dir) || this.wordAt(this.r, this.c, this.other());
  };
  Game.prototype.other = function () {
    return this.dir === "across" ? "down" : "across";
  };
  Game.prototype.locked = function (r, c) {
    var m = this.marks[r][c];
    return m === "ok" || m === "revealed";
  };
  Game.prototype.fixDir = function () {
    if (!this.wordAt(this.r, this.c, this.dir) && this.wordAt(this.r, this.c, this.other())) this.dir = this.other();
  };

  // A tap/click on a square: the same square again turns the direction.
  Game.prototype.select = function (r, c) {
    if (!this.isLetter(r, c)) return false;
    if (r === this.r && c === this.c) this.toggle();
    else {
      this.r = r;
      this.c = c;
      this.fixDir();
    }
    return true;
  };
  Game.prototype.toggle = function () {
    if (this.wordAt(this.r, this.c, this.other())) this.dir = this.other();
  };
  Game.prototype.setDir = function (dir) {
    if (this.wordAt(this.r, this.c, dir)) this.dir = dir;
  };

  // A clue chosen (Tab, a tap on the clue): the cursor goes to the word's FIRST square, so the
  // whole word can be written as on paper (letters already there are just written again).
  // (Jumping to the first empty square, as some apps do, made "ENGEL" come out "EENGL".)
  Game.prototype.goWord = function (i) {
    var w = this.p.words[i];
    if (!w) return;
    this.dir = w.direction;
    this.r = w.cells[0][0];
    this.c = w.cells[0][1];
  };
  // Tab / Shift+Tab: next / previous clue (round).
  Game.prototype.nextWord = function (step) {
    var n = this.p.words.length;
    if (!n) return;
    var cur = this.word();
    var i = cur ? cur.index : -1;
    this.goWord((((i + step) % n) + n) % n);
  };

  // Next / previous square of the current word (stays at the ends).
  Game.prototype.step = function (d) {
    var w = this.wordAt(this.r, this.c, this.dir);
    if (!w) return;
    for (var i = 0; i < w.cells.length; i++) {
      if (w.cells[i][0] === this.r && w.cells[i][1] === this.c) {
        var to = w.cells[i + d];
        if (to) {
          this.r = to[0];
          this.c = to[1];
        }
        return;
      }
    }
  };

  // A letter typed: fills the square (a checked-right or shown letter stays) and moves on.
  Game.prototype.type = function (ch) {
    ch = upper(ch);
    if (!LETTER.test(ch) || !this.isLetter(this.r, this.c)) return false;
    if (!this.locked(this.r, this.c)) {
      this.entries[this.r][this.c] = ch;
      this.marks[this.r][this.c] = "";
    }
    this.step(1);
    return true;
  };
  // Backspace: clears this square, or if it is empty, goes back one and clears that.
  Game.prototype.back = function () {
    if (this.entries[this.r][this.c] && !this.locked(this.r, this.c)) {
      this.entries[this.r][this.c] = "";
      this.marks[this.r][this.c] = "";
      return;
    }
    this.step(-1);
    if (!this.locked(this.r, this.c)) {
      this.entries[this.r][this.c] = "";
      this.marks[this.r][this.c] = "";
    }
  };
  Game.prototype.del = function () {
    if (!this.locked(this.r, this.c)) {
      this.entries[this.r][this.c] = "";
      this.marks[this.r][this.c] = "";
    }
  };

  // Arrow keys: an arrow across the current direction first turns the direction (if a word goes
  // that way); otherwise it moves to the next letter square that way (over gaps).
  Game.prototype.move = function (dr, dc) {
    var dir = dc ? "across" : "down";
    if (dir !== this.dir && this.wordAt(this.r, this.c, dir)) {
      this.dir = dir;
      return;
    }
    var r = this.r + dr;
    var c = this.c + dc;
    while (r >= 0 && c >= 0 && r < this.p.rows && c < this.p.cols) {
      if (this.isLetter(r, c)) {
        this.r = r;
        this.c = c;
        this.dir = dir;
        this.fixDir();
        return;
      }
      r += dr;
      c += dc;
    }
  };

  Game.prototype.cellsOf = function (scope) {
    if (scope === "letter") return [[this.r, this.c]];
    if (scope === "word") {
      var w = this.word();
      return w ? w.cells : [];
    }
    var out = [];
    this.p.grid.forEach(function (line, r) {
      line.forEach(function (ch, c) {
        if (ch) out.push([r, c]);
      });
    });
    return out;
  };
  // Sjekk: right letters are marked (and can no longer be erased by mistake), wrong ones red.
  Game.prototype.check = function (scope) {
    var res = { right: 0, wrong: 0, empty: 0 };
    var self = this;
    this.cellsOf(scope).forEach(function (rc) {
      var r = rc[0];
      var c = rc[1];
      var e = self.entries[r][c];
      if (!e) res.empty++;
      else if (e === self.p.grid[r][c]) {
        res.right++;
        if (self.marks[r][c] !== "revealed") self.marks[r][c] = "ok";
      } else {
        res.wrong++;
        self.marks[r][c] = "wrong";
      }
    });
    return res;
  };
  // Vis: fills in the answer (shown letters are marked).
  Game.prototype.reveal = function (scope) {
    var self = this;
    var n = 0;
    this.cellsOf(scope).forEach(function (rc) {
      var r = rc[0];
      var c = rc[1];
      if (self.entries[r][c] !== self.p.grid[r][c]) {
        self.entries[r][c] = self.p.grid[r][c];
        self.marks[r][c] = "revealed";
        n++;
      }
    });
    return n;
  };
  Game.prototype.reset = function () {
    var self = this;
    this.cellsOf("all").forEach(function (rc) {
      self.entries[rc[0]][rc[1]] = "";
      self.marks[rc[0]][rc[1]] = "";
    });
    this.shown = 0;
    if (this.p.words.length) this.goWord(0);
  };
  Game.prototype.progress = function () {
    var all = this.cellsOf("all");
    var self = this;
    var filled = all.filter(function (rc) {
      return self.entries[rc[0]][rc[1]];
    }).length;
    return { filled: filled, total: all.length };
  };
  Game.prototype.solved = function () {
    var self = this;
    var all = this.cellsOf("all");
    return (
      all.length > 0 &&
      all.every(function (rc) {
        return self.entries[rc[0]][rc[1]] === self.p.grid[rc[0]][rc[1]];
      })
    );
  };
  Game.prototype.wordDone = function (w) {
    var self = this;
    return w.cells.every(function (rc) {
      return self.entries[rc[0]][rc[1]];
    });
  };

  // Big screen: the answers one word at a time (clue order), all at once, or none.
  Game.prototype.showNext = function (step) {
    this.shown = Math.max(0, Math.min(this.p.words.length, this.shown + step));
    var w = this.p.words[this.shown - 1] || this.p.words[0];
    if (w && this.shown) {
      this.dir = w.direction;
      this.r = w.row;
      this.c = w.col;
    }
    return this.shown;
  };
  Game.prototype.answerShown = function (r, c) {
    if (!this.shown) return false;
    for (var i = 0; i < this.shown; i++) {
      var cells = this.p.words[i].cells;
      for (var j = 0; j < cells.length; j++) if (cells[j][0] === r && cells[j][1] === c) return true;
    }
    return false;
  };

  // Saved progress (per crossword and layout, in this browser).
  Game.prototype.storeKey = function () {
    return STORE_PREFIX + (this.p.id || "preview") + "_" + this.p.sig;
  };
  Game.prototype.save = function (storage) {
    try {
      storage.setItem(this.storeKey(), JSON.stringify({ e: this.entries, m: this.marks }));
    } catch (e) {
      /* private window / full: the game still works */
    }
  };
  Game.prototype.restore = function (storage) {
    var data;
    try {
      data = JSON.parse(storage.getItem(this.storeKey()) || "null");
    } catch (e) {
      data = null;
    }
    if (!data || !Array.isArray(data.e) || data.e.length !== this.p.rows) return false;
    var self = this;
    this.p.grid.forEach(function (line, r) {
      line.forEach(function (ch, c) {
        var e = data.e[r] && data.e[r][c];
        var m = data.m && data.m[r] && data.m[r][c];
        if (ch && typeof e === "string" && (e === "" || LETTER.test(e))) {
          self.entries[r][c] = e;
          self.marks[r][c] = ["ok", "wrong", "revealed"].indexOf(m) >= 0 && e ? m : "";
        }
      });
    });
    if (this.p.words.length) this.goWord(0);
    return true;
  };

  function clueLine(w) {
    return w.number + " " + DIR_LABEL[w.direction].toLowerCase() + ": " + (w.clue || "(mangler ledetråd)") + " (" + w.letters.length + ")";
  }

  // ── loading ───────────────────────────────────────────────────────────────

  // The generator puts the crossword in the link: #preview=<base64url of the JSON>.
  function encodePreview(data) {
    var bytes = new TextEncoder().encode(JSON.stringify(data));
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function readPreview(hashText) {
    var m = /(?:^#|&)preview=([^&]+)/.exec(hashText || "");
    if (!m) return null;
    try {
      var b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
      var bin = atob(b64 + "===".slice((b64.length + 3) % 4));
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
      return null;
    }
  }

  // The API address. Only on a local test server (localhost) may ?api=http://localhost:<port>/...
  // point at a local test backend; on bestefar.no it is always api.bestefar.no.
  function apiBase(hostname, search) {
    if (!/^(localhost|127\.0\.0\.1)$/.test(hostname || "")) return API;
    var a = new URLSearchParams(search || "").get("api") || "";
    return /^http:\/\/(localhost|127\.0\.0\.1):\d+\/[\w\/-]*$/.test(a) ? a.replace(/\/?$/, "/") : API;
  }

  // -> Promise of the crossword data. Never falls back to another crossword.
  function loadCrossword(opts) {
    var preview = readPreview(opts.hash);
    if (preview) return Promise.resolve(preview);
    var id = new URLSearchParams(opts.search || "").get("id") || "";
    if (!/^[a-f0-9]{24}$/i.test(id)) return Promise.reject({ code: "noid" });
    return opts.fetch((opts.api || API) + "play/" + encodeURIComponent(id)).then(
      function (res) {
        if (res.status === 404) throw { code: "notfound" };
        if (!res.ok) throw { code: "network" };
        return res.json().then(function (j) {
          return j.data || j;
        });
      },
      function () {
        throw { code: "network" };
      }
    );
  }

  // Square size in px: fill the space, between 18 and 64 px ("big" doubles small squares).
  function cellSize(width, height, rows, cols, big) {
    var s = Math.floor(Math.min(width / cols, height / rows));
    if (big) s = Math.max(s, 44);
    return Math.max(18, Math.min(64, s));
  }

  // ── the screen ────────────────────────────────────────────────────────────

  function start(win) {
    var doc = win.document;
    var $ = function (id) {
      return doc.getElementById(id);
    };
    var app = $("cw-app");
    var game = null;
    var bigScreen = false;
    var zoom = false;
    var cellEls = [];
    var clueEls = [];
    var storage = win.localStorage;
    var api = apiBase(win.location.hostname, win.location.search);
    var touch = !!(win.matchMedia && win.matchMedia("(hover: none) and (pointer: coarse)").matches);
    app.classList.toggle("touch", touch);
    $("cw-clues-sheet").hidden = touch;

    function say(text) {
      $("cw-say").textContent = text || "";
    }

    function build() {
      var p = game.p;
      doc.title = p.name + " - Kryssord - Bestefar.no";
      $("cw-name").textContent = p.name;
      var grid = $("cw-grid");
      grid.innerHTML = "";
      cellEls = [];
      p.grid.forEach(function (line, r) {
        cellEls.push([]);
        line.forEach(function (ch, c) {
          var el = doc.createElement("div");
          el.className = ch ? "cw-cell" : "cw-cell cw-gap";
          if (ch) {
            var n = p.numbers[r + "," + c];
            if (n) {
              var num = doc.createElement("span");
              num.className = "cw-num";
              num.textContent = n;
              el.appendChild(num);
            }
            var letter = doc.createElement("span");
            letter.className = "cw-ch";
            el.appendChild(letter);
            el.setAttribute("data-r", r);
            el.setAttribute("data-c", c);
          }
          grid.appendChild(el);
          cellEls[r].push(el);
        });
      });
      grid.style.gridTemplateColumns = "repeat(" + p.cols + ", var(--cell))";
      ["across", "down"].forEach(function (dir) {
        var list = $("cw-list-" + dir);
        list.innerHTML = "";
        p.words
          .filter(function (w) {
            return w.direction === dir;
          })
          .forEach(function (w) {
            var li = doc.createElement("li");
            var b = doc.createElement("button");
            b.type = "button";
            b.className = "cw-clue";
            b.setAttribute("data-i", w.index);
            var n = doc.createElement("b");
            n.textContent = w.number;
            var t = doc.createElement("span");
            t.textContent = (w.clue || "(mangler ledetråd)") + " (" + w.letters.length + ")";
            if (!w.clue) t.className = "cw-noclue";
            b.appendChild(n);
            b.appendChild(t);
            li.appendChild(b);
            list.appendChild(li);
            clueEls[w.index] = b;
          });
      });
      $("cw-print").hidden = !p.id;
      $("cw-back").hidden = !p.id;
      fit();
    }

    function fit() {
      if (!game) return;
      var box = $("cw-board");
      var w = box.clientWidth - 8;
      var h = box.clientHeight - 8;
      var s = cellSize(w > 0 ? w : 320, h > 0 ? h : 320, game.p.rows, game.p.cols, zoom);
      app.style.setProperty("--cell", s + "px");
      $("cw-zoom").hidden = !touch || cellSize(w, h, game.p.rows, game.p.cols, false) >= 40;
    }

    function paint() {
      var p = game.p;
      var cur = game.word();
      var inWord = {};
      if (cur)
        cur.cells.forEach(function (rc) {
          inWord[rc[0] + "," + rc[1]] = true;
        });
      p.grid.forEach(function (line, r) {
        line.forEach(function (ch, c) {
          if (!ch) return;
          var el = cellEls[r][c];
          var mark = game.marks[r][c];
          var showAnswer = bigScreen && game.answerShown(r, c);
          var text = bigScreen ? (showAnswer ? ch : "") : game.entries[r][c];
          el.lastChild.textContent = text;
          el.className =
            "cw-cell" +
            (r === game.r && c === game.c ? " cw-cur" : inWord[r + "," + c] ? " cw-word" : "") +
            (!bigScreen && mark ? " cw-" + mark : "") +
            (showAnswer ? " cw-shown" : "");
          el.setAttribute("aria-label", (p.numbers[r + "," + c] ? p.numbers[r + "," + c] + ", " : "") + (text || "tom"));
        });
      });
      clueEls.forEach(function (b, i) {
        var w = p.words[i];
        b.classList.toggle("cw-on", !!cur && cur.index === i);
        b.classList.toggle("cw-done", !bigScreen && game.wordDone(w));
      });
      $("cw-clue-text").textContent = cur ? clueLine(cur) : "";
      $("cw-dir").textContent = cur ? DIR_LABEL[game.dir] + " ⇄" : "";
      $("cw-dir").hidden = !cur || !game.wordAt(game.r, game.c, game.other());
      var prog = game.progress();
      $("cw-progress").textContent = prog.filled + " av " + prog.total + " ruter";
      $("cw-shown").textContent = game.shown + " av " + p.words.length + " svar vist";
      var curEl = cellEls[game.r] && cellEls[game.r][game.c];
      if (curEl && curEl.scrollIntoView && zoom) curEl.scrollIntoView({ block: "nearest", inline: "nearest" });
      if (cur && clueEls[cur.index] && clueEls[cur.index].scrollIntoView && !touch) clueEls[cur.index].scrollIntoView({ block: "nearest" });
    }

    // "Gratulerer" only at the moment the crossword becomes solved (not again on every button
    // press afterwards: found in the browser 30 Dec 2026).
    var wasSolved = false;
    function changed() {
      paint();
      game.save(storage);
      var now = game.solved();
      if (!bigScreen && now && !wasSolved) {
        $("cw-solved").hidden = false;
        say("Gratulerer! Kryssordet er løst.");
      }
      wasSolved = now;
    }

    // the clue list is a column on a PC; on phones/iPads a sheet opened with "Ledetråder"
    function closeMenus() {
      $("cw-menu-check").hidden = true;
      $("cw-menu-help").hidden = true;
      $("cw-reset-ask").hidden = true;
      $("cw-clues-sheet").hidden = touch && !bigScreen;
    }

    function result(res, scope) {
      if (!res.right && !res.wrong) return say(scope === "word" ? "Ordet er tomt." : "Ingen bokstaver å sjekke ennå.");
      if (!res.wrong) return say(res.empty ? "Alt riktig så langt!" : scope === "word" ? "Ordet er riktig!" : "Alt er riktig!");
      say(res.wrong === 1 ? "1 bokstav er feil (rød)." : res.wrong + " bokstaver er feil (røde).");
    }

    function setBig(on) {
      bigScreen = on;
      app.classList.toggle("big", on);
      closeMenus();
      $("cw-solved").hidden = true;
      if (on) {
        game.shown = 0;
        fullscreen(true);
      }
      say(on ? "Storskjerm: vis svarene ett og ett med «Neste svar» (eller pil høyre / mellomrom)." : "");
      fit();
      paint();
    }

    function fullscreen(on) {
      var el = doc.documentElement;
      try {
        if (on && !(doc.fullscreenElement || doc.webkitFullscreenElement)) {
          var req = el.requestFullscreen || el.webkitRequestFullscreen;
          if (req) {
            var p = req.call(el);
            if (p && p.catch) p.catch(function () {});
          }
        } else if (!on && (doc.fullscreenElement || doc.webkitFullscreenElement)) {
          var ex = doc.exitFullscreen || doc.webkitExitFullscreen;
          if (ex) ex.call(doc);
        }
      } catch (e) {
        /* not allowed here: the page still works */
      }
    }

    var actions = {
      "check-word": function () {
        result(game.check("word"), "word");
      },
      "check-all": function () {
        result(game.check("all"), "all");
      },
      "show-letter": function () {
        game.reveal("letter");
        game.step(1);
      },
      "show-word": function () {
        game.reveal("word");
      },
      "show-all": function () {
        game.reveal("all");
        say("Alle svarene er fylt inn.");
      },
      "reset-ask": function () {
        $("cw-reset-ask").hidden = false;
        return "keep";
      },
      "reset-yes": function () {
        game.reset();
        $("cw-solved").hidden = true;
        say("Kryssordet er tømt.");
      },
      "reset-no": function () {
        return "nochange";
      },
      big: function () {
        setBig(true);
        return "nochange";
      },
      "big-close": function () {
        setBig(false);
        fullscreen(false);
        return "nochange";
      },
      "next-answer": function () {
        game.showNext(1);
      },
      "prev-answer": function () {
        game.showNext(-1);
      },
      "all-answers": function () {
        game.shown = game.p.words.length;
      },
      "hide-answers": function () {
        game.shown = 0;
      },
      print: function () {
        win.open(api + "pdf/" + encodeURIComponent(game.p.id), "_blank", "noopener");
        return "nochange";
      },
      back: function () {
        win.location.href = CATALOG_URL;
        return "nochange";
      },
      full: function () {
        fullscreen(!(doc.fullscreenElement || doc.webkitFullscreenElement));
        return "nochange";
      },
      zoom: function () {
        zoom = !zoom;
        $("cw-zoom").textContent = zoom ? "Hele" : "Større";
        fit();
      },
      dir: function () {
        game.toggle();
      },
      clues: function () {
        $("cw-clues-sheet").hidden = false;
        return "keep";
      },
      "solved-close": function () {
        $("cw-solved").hidden = true;
        return "nochange";
      },
    };

    app.addEventListener("click", function (ev) {
      var t = ev.target;
      while (t && t !== app && !(t.getAttribute && (t.getAttribute("data-act") || t.getAttribute("data-r") !== null || t.getAttribute("data-i") !== null || t.getAttribute("data-key") || t.getAttribute("data-menu")))) t = t.parentNode;
      if (!t || t === app || !game) return;
      var menu = t.getAttribute("data-menu");
      if (menu) {
        var m = $(menu);
        var open = m.hidden;
        closeMenus();
        m.hidden = !open;
        return;
      }
      var key = t.getAttribute("data-key");
      if (key) {
        if (key === "back") game.back();
        else game.type(key);
        say("");
        return changed();
      }
      if (t.getAttribute("data-r") !== null && t.getAttribute("data-r") !== undefined && t.classList.contains("cw-cell")) {
        closeMenus();
        game.select(+t.getAttribute("data-r"), +t.getAttribute("data-c"));
        return paint();
      }
      if (t.getAttribute("data-i") !== null && t.getAttribute("data-i") !== undefined && t.classList.contains("cw-clue")) {
        closeMenus();
        game.goWord(+t.getAttribute("data-i"));
        return paint();
      }
      // an action returns "keep" (a menu stays open, nothing changed), "nochange" (menus close,
      // nothing changed) or nothing (menus close, the game changed)
      var act = actions[t.getAttribute("data-act")];
      if (!act) return;
      var out = act();
      if (out !== "keep") closeMenus();
      if (out === undefined) changed();
    });

    doc.addEventListener("keydown", function (ev) {
      if (!game || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      var k = ev.key;
      if (bigScreen) {
        if (k === "ArrowRight" || k === " " || k === "PageDown" || k === "Enter") game.showNext(1);
        else if (k === "ArrowLeft" || k === "PageUp" || k === "Backspace") game.showNext(-1);
        else if (k === "Escape") return setBig(false);
        else if (k === "a" || k === "A") game.shown = game.p.words.length;
        else return;
        ev.preventDefault();
        return paint();
      }
      if (k === "Escape") return closeMenus();
      if (k === "ArrowLeft") game.move(0, -1);
      else if (k === "ArrowRight") game.move(0, 1);
      else if (k === "ArrowUp") game.move(-1, 0);
      else if (k === "ArrowDown") game.move(1, 0);
      else if (k === "Tab") game.nextWord(ev.shiftKey ? -1 : 1);
      else if (k === " " || k === "Enter") game.toggle();
      else if (k === "Backspace") game.back();
      else if (k === "Delete") game.del();
      else if (k && k.length <= 2 && game.type(k)) say("");
      else return;
      ev.preventDefault();
      changed();
    });

    win.addEventListener("resize", function () {
      fit();
    });

    loadCrossword({ hash: win.location.hash, search: win.location.search, fetch: win.fetch.bind(win), api: api }).then(
      function (data) {
        var puzzle = makePuzzle(data);
        if (!puzzle.words.length) {
          $("cw-message").textContent = MESSAGES.empty;
          return;
        }
        game = new Game(puzzle);
        game.restore(storage);
        wasSolved = game.solved();
        app.classList.add("ready");
        build();
        paint();
        if (game.solved()) $("cw-solved").hidden = false;
      },
      function (err) {
        $("cw-message").textContent = MESSAGES[err && err.code] || MESSAGES.network;
      }
    );
  }

  var api = {
    makePuzzle: makePuzzle,
    Game: Game,
    clueLine: clueLine,
    encodePreview: encodePreview,
    readPreview: readPreview,
    loadCrossword: loadCrossword,
    apiBase: apiBase,
    cellSize: cellSize,
    hash: hash,
    start: start,
    MESSAGES: MESSAGES,
    API: API,
    CATALOG_URL: CATALOG_URL,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root && root.document && root.document.getElementById("cw-app")) start(root);
})(typeof window !== "undefined" ? window : null);
