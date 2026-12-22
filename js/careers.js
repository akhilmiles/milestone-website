/* Milestone Aluminium — careers page: live job openings from ERPNext */
(function () {
  "use strict";

  // ERPNext site that hosts the Job Openings and the Job Application web form.
  var ERP_URL = "https://portal.milestonealu.com";
  var API = ERP_URL + "/api/method/public_job_openings";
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

  function fmtDate(s) {
    if (!s) return "";
    var d = new Date(String(s).replace(" ", "T"));
    if (isNaN(d)) return "";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }

  function fmtMoney(n, cur) {
    try {
      return new Intl.NumberFormat("en-IN", { style: "currency", currency: cur || "INR", maximumFractionDigits: 0 }).format(n);
    } catch (e) { return (cur || "") + " " + n; }
  }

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

    var apply = el("a", "btn btn--primary", "Apply now");
    apply.href = ERP_URL + "/job_application/new?job_title=" + encodeURIComponent(job.name);
    apply.target = "_blank";
    apply.rel = "noopener";
    head.appendChild(apply);
    c.appendChild(head);

    var meta = el("ul", "job-meta");
    [dept, job.location, job.employment_type].forEach(function (v) { if (v) meta.appendChild(el("li", null, v)); });
    if (job.lower_range || job.upper_range) {
      var pay = [job.lower_range, job.upper_range].filter(Boolean).map(function (n) { return fmtMoney(n, job.currency); }).join(" – ");
      meta.appendChild(el("li", null, pay + (job.salary_per ? " / " + String(job.salary_per).toLowerCase() : "")));
    }
    c.appendChild(meta);

    var dates = [];
    if (job.posted_on) dates.push("Posted " + fmtDate(job.posted_on));
    if (job.closes_on) dates.push("Apply by " + fmtDate(job.closes_on));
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
    var today = new Date().toISOString().slice(0, 10);
    jobs = (jobs || []).filter(function (j) { return !j.closes_on || String(j.closes_on).slice(0, 10) >= today; });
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

  fetch(API, { headers: { Accept: "application/json" }, signal: ctrl ? ctrl.signal : undefined })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (data) { clearTimeout(timer); render(data && data.message); })
    .catch(function () {
      clearTimeout(timer);
      showState("We couldn't load the current openings just now. Please try again later.");
    });
})();
