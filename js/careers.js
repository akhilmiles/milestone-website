/* Milestone Aluminium — careers page: job openings published in ERPNext.
   jobs.json is refreshed from ERPNext's public /jobs page by the
   "Sync job openings" GitHub Action (scripts/sync_jobs.py). */
(function () {
  "use strict";

  var SOURCE = "jobs.json";
  var TIMEOUT_MS = 8000;

  var list = document.getElementById("jobsList");
  var state = document.getElementById("jobsState");
  var filters = document.getElementById("jobFilters");
  var fallback = document.getElementById("jobsFallback");
  if (!list) return;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // ERPNext stores "Department - Company abbr" (e.g. "Production - MAC"); show just the name.
  function cleanDept(d) { return d ? String(d).replace(/\s+-\s+[^-]+$/, "") : ""; }

  // ERPNext prints dates like "31 Jan, 2027".
  function parseDate(s) {
    var d = new Date(String(s || "").replace(",", ""));
    return isNaN(d) ? null : d;
  }

  // Only link out to ERPNext over https.
  function safeUrl(u) { return /^https:\/\//i.test(u || "") ? u : ""; }

  // Job descriptions come from ERPNext's rich-text editor: keep only safe formatting.
  var ALLOWED = { P: 1, BR: 1, STRONG: 1, B: 1, EM: 1, I: 1, U: 1, UL: 1, OL: 1, LI: 1, H3: 1, H4: 1, H5: 1, A: 1, SPAN: 1, DIV: 1 };
  function sanitize(html) {
    var doc = new DOMParser().parseFromString("<div>" + (html || "") + "</div>", "text/html");
    var root = doc.body.firstChild;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 3) return;
        if (c.nodeType !== 1) { c.remove(); return; }
        var tag = c.tagName;
        if (tag === "H1" || tag === "H2") {
          var h = doc.createElement("h4");
          while (c.firstChild) h.appendChild(c.firstChild);
          c.replaceWith(h); c = h; tag = "H4";
        }
        if (!ALLOWED[tag]) {
          if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|FORM|INPUT|BUTTON|TEXTAREA|SELECT|SVG|MATH|IMG|VIDEO|AUDIO|LINK|META)$/.test(tag)) { c.remove(); return; }
          while (c.firstChild) node.insertBefore(c.firstChild, c);
          c.remove(); return;
        }
        Array.prototype.slice.call(c.attributes).forEach(function (a) {
          if (!(tag === "A" && a.name === "href")) c.removeAttribute(a.name);
        });
        if (tag === "A") {
          var href = c.getAttribute("href") || "";
          if (!/^(https?:|mailto:)/i.test(href.trim())) c.removeAttribute("href");
          else { c.setAttribute("target", "_blank"); c.setAttribute("rel", "noopener noreferrer"); }
        }
        walk(c);
      });
    })(root);
    return root.innerHTML;
  }

  function card(job) {
    var dept = cleanDept(job.department);
    var c = el("article", "job-card");
    if (dept) c.setAttribute("data-dept", dept);

    var head = el("div", "job-card__head");
    var titles = el("div");
    titles.appendChild(el("h3", null, job.job_title || job.designation || "Open position"));
    if (job.designation && job.designation !== job.job_title) titles.appendChild(el("p", "job-card__sub", job.designation));
    head.appendChild(titles);

    var applyUrl = safeUrl(job.apply_url);
    if (applyUrl) {
      var apply = el("a", "btn btn--primary", "Apply now");
      apply.href = applyUrl;
      apply.target = "_blank";
      apply.rel = "noopener";
      head.appendChild(apply);
    }
    c.appendChild(head);

    var meta = el("ul", "job-meta");
    [dept, job.location, job.employment_type].forEach(function (v) { if (v) meta.appendChild(el("li", null, v)); });
    if (job.salary) meta.appendChild(el("li", null, job.salary));
    c.appendChild(meta);

    var dates = [];
    if (job.posted) dates.push("Posted " + job.posted);
    if (job.closes_on) dates.push("Apply by " + job.closes_on);
    if (dates.length) c.appendChild(el("p", "job-card__dates", dates.join(" · ")));

    if (job.description) {
      var det = el("details", "job-card__desc");
      det.appendChild(el("summary", null, "Job description"));
      var body = el("div", "job-card__body");
      body.innerHTML = sanitize(job.description);
      det.appendChild(body);
      c.appendChild(det);
    }
    return c;
  }

  function buildFilters(depts) {
    if (depts.length < 2) return;
    ["All"].concat(depts).forEach(function (d, i) {
      var b = el("button", i === 0 ? "on" : null, d);
      b.type = "button";
      b.addEventListener("click", function () {
        filters.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); });
        list.querySelectorAll(".job-card").forEach(function (cardEl) {
          cardEl.classList.toggle("is-hidden", i !== 0 && cardEl.getAttribute("data-dept") !== d);
        });
      });
      filters.appendChild(b);
    });
    filters.hidden = false;
  }

  function showState(msg) {
    state.textContent = msg;
    state.hidden = false;
    fallback.hidden = false;
  }

  function render(jobs) {
    var today = new Date(); today.setHours(0, 0, 0, 0);
    jobs = (jobs || []).filter(function (j) { var d = parseDate(j.closes_on); return !d || d >= today; });
    if (!jobs.length) { showState("There are no open positions right now."); return; }
    state.hidden = true;
    var depts = [];
    jobs.forEach(function (j) {
      var d = cleanDept(j.department);
      if (d && depts.indexOf(d) < 0) depts.push(d);
      list.appendChild(card(j));
    });
    buildFilters(depts);
    fallback.hidden = false;
  }

  var ctrl = "AbortController" in window ? new AbortController() : null;
  var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, TIMEOUT_MS);

  fetch(SOURCE + "?t=" + Date.now(), { cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (data) { clearTimeout(timer); render(data && data.jobs); })
    .catch(function () {
      clearTimeout(timer);
      showState("We couldn't load the current openings just now. Please try again later.");
    });
})();
