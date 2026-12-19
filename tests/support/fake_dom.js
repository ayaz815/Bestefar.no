// A very small DOM for tests/plain-player.test.js: only what
// httpd.www/bestefar-plain/data/plain.js uses (elements by id from index.html,
// hidden, classList, textContent, attributes, click/keydown listeners,
// createElement/appendChild). No layout: sizes are 0, so the text fitting does nothing.
class ClassList {
  constructor(list) { this.set = new Set(list); }
  add(c) { this.set.add(c); }
  remove(c) { this.set.delete(c); }
  contains(c) { return this.set.has(c); }
  toggle(c, force) {
    const on = force === undefined ? !this.set.has(c) : !!force;
    if (on) this.set.add(c); else this.set.delete(c);
    return on;
  }
}

class El {
  constructor(doc, tag, attrs = {}) {
    this.ownerDocument = doc;
    this.tagName = tag.toUpperCase();
    this.attrs = { ...attrs };
    this.id = attrs.id || "";
    this.hidden = "hidden" in attrs;
    this.classList = new ClassList(String(attrs.class || "").split(/\s+/).filter(Boolean));
    this.children = [];
    this.listeners = {};
    this.style = {};
    this.ownText = "";
    this.innerHTML = "";
    this.scrollTop = 0;
    this.clientHeight = 0;
    this.scrollHeight = 0;
  }
  get className() { return [...this.classList.set].join(" "); }
  set className(v) { this.classList = new ClassList(String(v).split(/\s+/).filter(Boolean)); }
  get textContent() { return this.ownText + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this.ownText = String(v); this.children = []; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn); }
  dispatch(type, extra = {}) {
    (this.listeners[type] || []).slice().forEach((fn) => fn({ type, target: this, preventDefault() {}, ...extra }));
  }
  click() { this.dispatch("click"); }
  appendChild(child) { this.children.push(child); return child; }
}

// Elements with an id in the page, with their class and hidden attribute.
function parseIds(html) {
  const found = [];
  const tag = /<([a-z0-9]+)\b([^>]*)>/gi;
  let m;
  while ((m = tag.exec(html))) {
    const attrText = m[2];
    const id = /\sid="([^"]+)"/.exec(attrText);
    if (!id) continue;
    const attrs = { id: id[1] };
    const cls = /\sclass="([^"]*)"/.exec(attrText);
    if (cls) attrs.class = cls[1];
    if (/\shidden(\s|=|\/?$)/.test(attrText)) attrs.hidden = "";
    found.push([m[1], attrs]);
  }
  return found;
}

function makeWindow(html, { search = "", fetch, localStorage, sessionStorage }) {
  const doc = new El(null, "#document");
  doc.title = "";
  doc.els = {};
  for (const [tagName, attrs] of parseIds(html)) doc.els[attrs.id] = new El(doc, tagName, attrs);
  doc.getElementById = (id) => doc.els[id] || null;
  doc.createElement = (tagName) => new El(doc, tagName);
  const win = {
    document: doc,
    location: { search, href: "https://bestefar.no/bestefar-plain/index.html" + search },
    top: { location: { href: "" } },
    fetch,
    localStorage,
    sessionStorage,
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    getComputedStyle: () => ({ fontSize: "24px", paddingTop: "0px", paddingBottom: "0px" }),
  };
  doc.defaultView = win;
  return win;
}

module.exports = { makeWindow, parseIds };
