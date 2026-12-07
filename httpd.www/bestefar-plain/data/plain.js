// Vanlig Quiz (PlainQuiz) player, client 3 Dec 2026.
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

  // Resolves to { quizName, quizInfo, questions }; rejects with an Error whose .code
  // is "no_show", "locked", "not_found" or "network".
  function loadQuiz(opts) {
    var showId = opts.showId;
    var fail = function (code) { var e = new Error(code); e.code = code; return e; };
    if (!showId) return Promise.reject(fail("no_show"));
    var toQuiz = function (data) {
      return { quizName: String(data.quizName || "").trim(), quizInfo: String(data.quizInfo || "").trim(), questions: questionsFrom(data) };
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
      $("pq-main").scrollTop = 0;
    }

    function goCatalog(e) {
      if (e) e.preventDefault();
      try { win.top.location.href = CATALOG_URL; } catch (err) { win.location.href = CATALOG_URL; }
    }

    function render() {
      var n = quiz.questions.length;
      $("pq-bottom").hidden = false;
      $("pq-prev").disabled = index < 0;
      $("pq-next").disabled = index >= n;
      $("pq-next").textContent = index === n - 1 ? "Ferdig ›" : index < 0 ? "Start ›" : "Neste ›";
      $("pq-count").textContent = index >= 0 && index < n ? (index + 1) + " / " + n : "";
      closeNotes();
      if (index < 0) {
        $("pq-top-title").textContent = "Vanlig Quiz";
        show("title");
      } else if (index >= n) {
        $("pq-top-title").textContent = quiz.quizName || "Vanlig Quiz";
        show("end");
      } else {
        var q = quiz.questions[index];
        $("pq-top-title").textContent = q.n + ". Spørsmål";
        $("pq-question-text").textContent = q.question;
        $("pq-answer-text").textContent = q.answer || "-";
        $("pq-answer-box").hidden = true;
        $("pq-show-answer").hidden = false;
        q.cleanNotes = q.cleanNotes === undefined ? cleanNotes(q.notes, doc) : q.cleanNotes;
        $("pq-show-notes").hidden = !q.cleanNotes;
        show("question");
      }
    }

    function go(i) {
      if (!quiz) return;
      index = Math.max(-1, Math.min(quiz.questions.length, i));
      render();
    }

    function openList() {
      if (!quiz) return;
      if (view === "list") return render();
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
      $("pq-top-title").textContent = "Alle spørsmål";
      $("pq-count").textContent = "";
      show("list");
    }

    function openNotes() {
      var q = quiz && quiz.questions[index];
      if (!q || !q.cleanNotes) return;
      $("pq-notes-body").innerHTML = q.cleanNotes;
      $("pq-notes").classList.add("open");
    }
    function closeNotes() { $("pq-notes").classList.remove("open"); }

    $("pq-catalog").addEventListener("click", goCatalog);
    $("pq-end-catalog").addEventListener("click", goCatalog);
    $("pq-list-btn").addEventListener("click", openList);
    $("pq-start").addEventListener("click", function () { go(0); });
    $("pq-restart").addEventListener("click", function () { go(-1); });
    $("pq-prev").addEventListener("click", function () { go(view === "list" ? index : index - 1); });
    $("pq-next").addEventListener("click", function () { go(view === "list" ? index : index + 1); });
    $("pq-show-answer").addEventListener("click", function () {
      $("pq-answer-box").hidden = false;
      $("pq-show-answer").hidden = true;
    });
    $("pq-show-notes").addEventListener("click", openNotes);
    $("pq-notes-close").addEventListener("click", closeNotes);
    $("pq-notes").addEventListener("click", function (e) { if (e.target === $("pq-notes")) closeNotes(); });

    doc.addEventListener("keydown", function (e) {
      if (!quiz) return;
      if (e.key === "Escape") return closeNotes();
      if ($("pq-notes").classList.contains("open")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") go(index + 1);
      else if (e.key === "ArrowLeft" || e.key === "PageUp") go(index - 1);
    });

    // Swipe left/right on phones and tablets.
    var touchX = null, touchY = null;
    $("pq-main").addEventListener("touchstart", function (e) {
      touchX = e.touches[0].clientX; touchY = e.touches[0].clientY;
    }, { passive: true });
    $("pq-main").addEventListener("touchend", function (e) {
      if (touchX === null || !quiz || view === "list") return;
      var dx = e.changedTouches[0].clientX - touchX, dy = e.changedTouches[0].clientY - touchY;
      touchX = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(index + (dx < 0 ? 1 : -1));
    }, { passive: true });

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
        $("pq-quiz-info").textContent = q.quizInfo;
        $("pq-quiz-info").hidden = !q.quizInfo;
        if (!q.questions.length) {
          $("pq-message").textContent = MESSAGES.empty;
          return;
        }
        $("pq-list-btn").hidden = false;
        go(-1);
      },
      function (err) {
        $("pq-message").textContent = MESSAGES[err.code] || MESSAGES.network;
      }
    );
  }

  var api = { playKey: playKey, questionsFrom: questionsFrom, cleanNotes: cleanNotes, loadQuiz: loadQuiz, MESSAGES: MESSAGES, PLAY_API: PLAY_API, PREVIEW_KEY: PREVIEW_KEY, CATALOG_URL: CATALOG_URL };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root && root.document && root.document.getElementById("pq-app")) start(root);
})(typeof window !== "undefined" ? window : null);
