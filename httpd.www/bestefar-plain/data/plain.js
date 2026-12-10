// Vanlig Quiz (PlainQuiz) player, client 3 Dec 2026; AudioQuiz layout 10 Dec 2026.
//   index.html?show=<id>[&key=<play key>]
// The show comes from the backend's key-checked read route (/api/play/plain/<id>),
// or, for the generator's Preview, from localStorage "pq_preview_json" (same site,
// same id). Questions are numbered by their page in the generator, so the numbers
// match the printed answer sheets (1-32).
(function (root) {
  "use strict";

  var PLAY_API = "https://api.bestefar.no/api/play/plain/";
  var PREVIEW_KEY = "pq_preview_json";
  var CATALOG_URL = "/home/sporreleker";

  // Play key from bestefar.no's Start button (access control, valid 12 h). Saved for
  // this tab, so a reload without ?key= still opens the show. "" when the switch is off.
  function playKey(search, storage, showId) {
    var storageKey = "pq_play_key:" + showId;
    var key = new URLSearchParams(search || "").get("key") || "";
    try {
      if (key) storage.setItem(storageKey, key);
      else key = storage.getItem(storageKey) || "";
    } catch (e) {}
    return key;
  }

  // The show's questions in page order; pages without a question are skipped.
  function questionsFrom(data) {
    var screens = (data && (data.screens || data.quizForms)) || [];
    return screens
      .filter(function (s) { return s && String(s.question || "").trim(); })
      .map(function (s) {
        return {
          n: parseInt(s.page, 10) || 0,
          question: String(s.question).trim(),
          answer: String(s.answer || "").trim(),
          notes: String(s.additionalNotes || ""),
        };
      })
      .filter(function (q) { return q.n >= 1 && q.n <= 32; })
      .sort(function (a, b) { return a.n - b.n; });
  }

  // QuizMaster notes are HTML from the generator's editor. Keep the formatting,
  // drop anything that could run code. Returns "" when there is no real text or image.
  function cleanNotes(html, doc) {
    if (!html || !String(html).trim()) return "";
    var parsed = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html");
    var box = parsed.body.firstChild;
    var bad = box.querySelectorAll("script,style,iframe,object,embed,form,input,button,link,meta,base,svg,math");
    for (var i = 0; i < bad.length; i++) bad[i].parentNode.removeChild(bad[i]);
    var all = box.querySelectorAll("*");
    for (var j = 0; j < all.length; j++) {
      var el = all[j];
      for (var k = el.attributes.length - 1; k >= 0; k--) {
        var name = el.attributes[k].name.toLowerCase();
        var value = el.attributes[k].value;
        var isUrl = name === "href" || name === "src" || name === "xlink:href" || name === "action" || name === "formaction";
        if (name.indexOf("on") === 0 || (isUrl && !/^(https?:|mailto:|data:image\/)/i.test(value.trim()))) {
          el.removeAttribute(el.attributes[k].name);
        }
      }
      if (el.tagName === "A") { el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener"); }
    }
    var hasContent = box.textContent.trim() || box.querySelector("img");
    return hasContent ? box.innerHTML : "";
  }

  function previewShow(storage, showId) {
    try {
      var data = JSON.parse(storage.getItem(PREVIEW_KEY) || "null");
      return data && String(data.id) === String(showId) ? data : null;
    } catch (e) {
      return null;
    }
  }

  // Resolves to { quizName, quizInfo, quizAuthor, questions }; rejects with an Error whose .code
  // is "no_show", "locked", "not_found" or "network".
  function loadQuiz(opts) {
    var showId = opts.showId;
    var fail = function (code) { var e = new Error(code); e.code = code; return e; };
    if (!showId) return Promise.reject(fail("no_show"));
    var toQuiz = function (data) {
      return {
        quizName: String(data.quizName || "").trim(),
        quizInfo: String(data.quizInfo || "").trim(),
        quizAuthor: String(data.quizAuthor || "").trim(), // "Forfatter" under the answer
        questions: questionsFrom(data),
      };
    };
    var preview = previewShow(opts.localStorage, showId);
    if (preview) return Promise.resolve(toQuiz(preview));
    var key = playKey(opts.search, opts.sessionStorage, showId);
    var url = PLAY_API + encodeURIComponent(showId) + (key ? "?key=" + encodeURIComponent(key) : "");
    return opts.fetch(url).then(
      function (r) {
        if (r.status === 401 || r.status === 403) throw fail("locked");
        if (r.status === 404 || r.status === 400) throw fail("not_found");
        if (!r.ok) throw fail("network");
        return r.json().then(toQuiz);
      },
      function () { throw fail("network"); }
    );
  }

  var MESSAGES = {
    no_show: "Fant ingen quiz. Åpne quizen fra quiz-listen på bestefar.no.",
    locked: "Denne quizen er låst, eller lenken er for gammel. Åpne den på nytt fra quiz-listen på bestefar.no.",
    not_found: "Fant ikke denne quizen.",
    network: "Kunne ikke laste quizen. Sjekk nettet og prøv igjen.",
    empty: "Denne quizen har ingen spørsmål ennå.",
  };

  // Top bar title per screen (the AudioQuiz shows "1. Melodi"; here "1. Spørsmål").
  function topTitle(view, q) {
    if (view === "question" && q) return q.n + ". Spørsmål";
    if (view === "list") return "Alle spørsmål";
    return "Vanlig Quiz";
  }

  // Long question/answer: the text gets smaller (down to 14 px) so the box keeps its
  // size, like the AudioQuiz (#aq-fit-text); anything still too long scrolls.
  function fitText(el, box) {
    if (!el || !box) return;
    var css = el.ownerDocument.defaultView.getComputedStyle.bind(el.ownerDocument.defaultView);
    el.style.fontSize = "";
    el.style.overflowY = "";
    var b = css(box);
    var room = box.clientHeight - parseFloat(b.paddingTop) - parseFloat(b.paddingBottom);
    var size = parseFloat(css(el).fontSize) || 24;
    while (size > 14 && el.scrollHeight > room) {
      size -= 1;
      el.style.fontSize = size + "px";
    }
    if (el.scrollHeight > room) el.style.overflowY = "auto";
  }

  // ── The page ────────────────────────────────────────────────────────────────
  function start(win) {
    var doc = win.document;
    var $ = function (id) { return doc.getElementById(id); };
    var quiz = null;
    var index = -1; // -1 title, 0..n-1 questions, n end
    var view = "loading";

    function show(name) {
      view = name;
      ["pq-loading", "pq-title", "pq-question", "pq-list", "pq-end"].forEach(function (id) {
        $(id).classList.toggle("active", id === "pq-" + name);
      });
      $("pq-list").scrollTop = 0;
      $("pq-end").scrollTop = 0;
    }

    function goCatalog(e) {
      if (e) e.preventDefault();
      try { win.top.location.href = CATALOG_URL; } catch (err) { win.location.href = CATALOG_URL; }
    }

    // The edges of the screen step back / forward (AudioQuiz): none before the title,
    // the end screen's "next" is the list of all questions.
    // The list icon top right: on the questions and the list only (the title screen in
    // his mockup has just ↑; the end screen has its own "se listen over alle").
    function sideZones() {
      $("pq-prev").hidden = !quiz || (view !== "list" && index < 0);
      $("pq-next").hidden = !quiz || view === "list";
      $("pq-list-btn").hidden = !quiz || (view !== "question" && view !== "list");
    }

    function setAnswer(open) {
      $("pq-answer-text").hidden = !open;
      $("pq-answer-hint").hidden = open;
      $("pq-answer-box").setAttribute("aria-expanded", open ? "true" : "false");
      if (open) fitText($("pq-answer-text"), $("pq-answer-box"));
    }

    function render() {
      var n = quiz.questions.length;
      closeNotes();
      if (index < 0) {
        show("title");
      } else if (index >= n) {
        show("end");
      } else {
        var q = quiz.questions[index];
        $("pq-question-text").textContent = q.question;
        $("pq-answer-text").textContent = q.answer || "-";
        q.cleanNotes = q.cleanNotes === undefined ? cleanNotes(q.notes, doc) : q.cleanNotes;
        $("pq-show-notes").hidden = !q.cleanNotes;
        show("question");
        setAnswer(false);
        fitText($("pq-question-text"), $("pq-question-box"));
      }
      $("pq-top-title").textContent = topTitle(view, quiz.questions[index]);
      sideZones();
    }

    function go(i) {
      if (!quiz) return;
      index = Math.max(-1, Math.min(quiz.questions.length, i));
      render();
    }

    function next() {
      if (!quiz) return;
      if (view === "list") return;
      if (index >= quiz.questions.length) return openList();
      go(index + 1);
    }
    function prev() {
      if (!quiz) return;
      if (view === "list") return render(); // back to where the list was opened from
      if (index >= 0) go(index - 1);
    }

    function openList() {
      if (!quiz) return;
      if (view === "list") return render();
      closeNotes();
      var ul = $("pq-list-items");
      ul.textContent = "";
      quiz.questions.forEach(function (q, i) {
        var li = doc.createElement("li");
        var b = doc.createElement("button");
        b.type = "button";
        if (i === index) b.className = "current";
        var num = doc.createElement("span");
        num.className = "n";
        num.textContent = q.n + ".";
        var text = doc.createElement("span");
        text.textContent = q.question;
        b.appendChild(num);
        b.appendChild(text);
        b.addEventListener("click", function () { go(i); });
        li.appendChild(b);
        ul.appendChild(li);
      });
      show("list");
      $("pq-top-title").textContent = topTitle("list");
      sideZones();
    }

    function openNotes() {
      var q = quiz && quiz.questions[index];
      if (view !== "question" || !q || !q.cleanNotes) return;
      $("pq-notes-body").innerHTML = q.cleanNotes;
      $("pq-notes-body").scrollTop = 0;
      $("pq-notes").classList.add("open");
    }
    function closeNotes() { $("pq-notes").classList.remove("open"); }
    function notesOpen() { return $("pq-notes").classList.contains("open"); }

    $("pq-catalog").addEventListener("click", goCatalog);
    $("pq-list-btn").addEventListener("click", openList);
    $("pq-start").addEventListener("click", function () { go(0); });
    $("pq-restart").addEventListener("click", function () { go(0); });
    $("pq-end-list").addEventListener("click", openList);
    $("pq-prev").addEventListener("click", prev);
    $("pq-next").addEventListener("click", next);
    $("pq-answer-box").addEventListener("click", function () {
      setAnswer($("pq-answer-text").hidden);
    });
    $("pq-show-notes").addEventListener("click", openNotes);
    $("pq-notes-close").addEventListener("click", closeNotes);

    doc.addEventListener("keydown", function (e) {
      if (!quiz) return;
      if (e.key === "Escape") return closeNotes();
      if (notesOpen()) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") next();
      else if (e.key === "ArrowLeft" || e.key === "PageUp") prev();
    });

    // Swipe left/right on phones and tablets.
    var touchX = null, touchY = null;
    $("pq-main").addEventListener("touchstart", function (e) {
      touchX = e.touches[0].clientX; touchY = e.touches[0].clientY;
    }, { passive: true });
    $("pq-main").addEventListener("touchend", function (e) {
      if (touchX === null || !quiz || view === "list" || notesOpen()) { touchX = null; return; }
      var dx = e.changedTouches[0].clientX - touchX, dy = e.changedTouches[0].clientY - touchY;
      touchX = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? next : prev)();
    }, { passive: true });

    // Rotation / window size: fit the texts again.
    win.addEventListener("resize", function () {
      if (view !== "question") return;
      fitText($("pq-question-text"), $("pq-question-box"));
      if (!$("pq-answer-text").hidden) fitText($("pq-answer-text"), $("pq-answer-box"));
    });

    var params = new URLSearchParams(win.location.search);
    loadQuiz({
      showId: params.get("show") || "",
      search: win.location.search,
      sessionStorage: win.sessionStorage,
      localStorage: win.localStorage,
      fetch: win.fetch.bind(win),
    }).then(
      function (q) {
        quiz = q;
        doc.title = (q.quizName || "Vanlig Quiz") + " - Bestefar.no";
        $("pq-quiz-name").textContent = q.quizName;
        $("pq-author-name").textContent = q.quizAuthor;
        $("pq-author").hidden = !q.quizAuthor;
        if (!q.questions.length) {
          quiz = null;
          $("pq-message").textContent = MESSAGES.empty;
          return;
        }
        go(-1);
      },
      function (err) {
        $("pq-message").textContent = MESSAGES[err.code] || MESSAGES.network;
      }
    );
  }

  // start is exported for tests/plain-player.test.js (runs the page on a small fake DOM).
  var api = { playKey: playKey, questionsFrom: questionsFrom, cleanNotes: cleanNotes, loadQuiz: loadQuiz, topTitle: topTitle, start: start, MESSAGES: MESSAGES, PLAY_API: PLAY_API, PREVIEW_KEY: PREVIEW_KEY, CATALOG_URL: CATALOG_URL };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root && root.document && root.document.getElementById("pq-app")) start(root);
})(typeof window !== "undefined" ? window : null);
