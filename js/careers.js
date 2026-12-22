/* Milestone Aluminium — careers page: job openings published in ERPNext.
   jobs.json is refreshed from ERPNext's public /jobs page by the
   "Sync job openings" GitHub Action (scripts/sync_jobs.py).
   Applications are sent from the on-page form to milestone.api.job_application
   (custom "milestone" app on ERPNext), which creates a Job Applicant and
   attaches the CV as a private file. ERPNext must list this site in
   allow_cors so the browser can read its reply. */
(function () {
  "use strict";

  var SOURCE = "jobs.json";
  var TIMEOUT_MS = 8000;
  var ERP_URL = "https://portal.milestonealu.com";
  var SUBMIT_URL = ERP_URL + "/api/method/milestone.api.job_application";
  var CV_MAX = 5 * 1024 * 1024;
  var CLOUD_HOST = "cloud.milestonealuminium.com";

  var list = document.getElementById("jobsList");
  var state = document.getElementById("jobsState");
  var filters = document.getElementById("jobFilters");
  var fallback = document.getElementById("jobsFallback");
  var searchWrap = document.getElementById("jobSearchWrap");
  var search = document.getElementById("jobSearch");
  var noMatch = document.getElementById("jobsNoMatch");
  var activeDept = "";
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
        if (tag === "OL" && c.querySelector(':scope > li[data-list="bullet"]')) {
          var ul = doc.createElement("ul");
          while (c.firstChild) ul.appendChild(c.firstChild);
          c.replaceWith(ul); c = ul; tag = "UL";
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
    var descText = new DOMParser().parseFromString(job.description || "", "text/html").body.textContent || "";
    c.setAttribute("data-search", [job.job_title, job.designation, dept, job.location, job.employment_type, descText].join(" ").toLowerCase());

    var head = el("div", "job-card__head");
    var titles = el("div");
    titles.appendChild(el("h3", null, job.job_title || job.designation || "Open position"));
    if (job.designation && job.designation !== job.job_title) titles.appendChild(el("p", "job-card__sub", job.designation));
    head.appendChild(titles);

    if (job.name) {
      var apply = el("button", "btn btn--primary", "Apply now");
      apply.type = "button";
      apply.addEventListener("click", function () { openApply(job); });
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

  // Department chip and search box work together: a card shows when it matches both.
  function applyFilters() {
    var words = (search.value || "").toLowerCase().split(/\s+/).filter(Boolean);
    var shown = 0;
    list.querySelectorAll(".job-card").forEach(function (cardEl) {
      var text = cardEl.getAttribute("data-search") || "";
      var ok = (!activeDept || cardEl.getAttribute("data-dept") === activeDept) &&
        words.every(function (w) { return text.indexOf(w) >= 0; });
      cardEl.classList.toggle("is-hidden", !ok);
      if (ok) shown++;
    });
    noMatch.hidden = shown > 0;
  }

  function buildFilters(depts) {
    searchWrap.hidden = false;
    search.addEventListener("input", applyFilters);
    if (depts.length < 2) return;
    ["All"].concat(depts).forEach(function (d, i) {
      var b = el("button", i === 0 ? "on" : null, d);
      b.type = "button";
      b.addEventListener("click", function () {
        filters.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); });
        activeDept = i === 0 ? "" : d;
        applyFilters();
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
      list.insertBefore(card(j), noMatch);
    });
    buildFilters(depts);
    fallback.hidden = false;
  }

  /* ---------- Application form ---------- */
  var dialog = document.getElementById("applyDialog");
  var form = document.getElementById("applyForm");
  var msg = document.getElementById("applyMsg");
  var submitBtn = document.getElementById("applySubmit");
  var cloudLink = document.getElementById("cloudLink");
  var countries = Array.prototype.map.call(document.querySelectorAll("#countryList option"), function (o) { return o.value; });
  var currentJob = null;

  // First link to our Nextcloud found in the job description (HR adds a File-drop link there).
  function findCloudLink(html) {
    var doc = new DOMParser().parseFromString(html || "", "text/html");
    var a = Array.prototype.find.call(doc.querySelectorAll("a[href]"), function (x) {
      try { return new URL(x.getAttribute("href")).hostname === CLOUD_HOST; } catch (e) { return false; }
    });
    return a ? a.getAttribute("href") : "";
  }

  function setMsg(text, ok) {
    msg.textContent = text || "";
    msg.classList.toggle("is-ok", !!ok);
  }

  function openApply(job) {
    currentJob = job;
    document.getElementById("applyTitle").textContent = job.job_title || "Open position";
    document.getElementById("applyBody").hidden = false;
    document.getElementById("applyDone").hidden = true;
    setMsg("");
    var cloud = findCloudLink(job.description);
    cloudLink.hidden = !cloud;
    if (cloud) cloudLink.href = cloud;
    document.getElementById("cvHint").textContent = cloud
      ? "Paste a link to your CV, or upload it using the Upload CV button below."
      : "Paste a link to your CV (Google Drive, OneDrive, Dropbox…) if you prefer.";
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute("open", "");
    form.applicant_name.focus();
  }

  function closeApply() {
    if (dialog.close) dialog.close(); else dialog.removeAttribute("open");
  }

  // ERPNext error replies carry messages in _server_messages (JSON in JSON) or exception.
  function erpError(body) {
    var out = [];
    try {
      JSON.parse(body._server_messages || "[]").forEach(function (m) {
        try { m = JSON.parse(m).message || m; } catch (e) {}
        out.push(String(m));
      });
    } catch (e) {}
    if (!out.length && body.exception) out.push(String(body.exception).split(":").slice(1).join(":") || body.exception);
    var tmp = document.createElement("div");
    tmp.innerHTML = out.join(" ");
    return tmp.textContent.trim();
  }

  if (dialog && form) {
    dialog.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", closeApply); });
    dialog.addEventListener("click", function (e) { if (e.target === dialog) closeApply(); });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!currentJob) return;
      if (form.company_hp.value) { closeApply(); return; } // bot

      var name = form.applicant_name.value.trim();
      var email = form.email_id.value.trim();
      var country = form.country.value.trim();
      var cv = form.resume_link.value.trim();
      var lo = form.lower_range.value, hi = form.upper_range.value;

      if (!name || !email) { setMsg("Please enter your name and email."); return; }
      if (!form.email_id.checkValidity()) { setMsg("Please enter a valid email address."); form.email_id.focus(); return; }
      if (country && countries.indexOf(country) < 0) { setMsg("Please pick your country from the list."); form.country.focus(); return; }
      if (cv && !/^https?:\/\/\S+$/i.test(cv)) { setMsg("The CV link should start with https://"); form.resume_link.focus(); return; }
      if (lo && hi && Number(lo) > Number(hi)) { setMsg("The expected salary 'From' should be lower than 'To'."); return; }
      var file = form.resume.files && form.resume.files[0];
      if (file) {
        if (!/\.(pdf|docx?)$/i.test(file.name)) { setMsg("Please upload your CV as a PDF or Word document."); return; }
        if (file.size > CV_MAX) { setMsg("Your CV is larger than 5 MB. Please upload a smaller file."); return; }
      }

      // multipart POST without credentials: ERPNext handles it as a guest request.
      var body = new FormData();
      body.append("job_opening", currentJob.name);
      body.append("applicant_name", name);
      body.append("email", email);
      body.append("phone", form.phone_number.value.trim());
      body.append("country", country);
      body.append("resume_link", cv);
      body.append("cover_letter", form.cover_letter.value.trim());
      if (lo) body.append("lower_range", lo);
      if (hi) body.append("upper_range", hi);
      if (file) body.append("resume", file, file.name);

      submitBtn.disabled = true;
      var label = submitBtn.textContent;
      submitBtn.textContent = "Sending…";
      setMsg("");

      fetch(SUBMIT_URL, { method: "POST", body: body, credentials: "omit", headers: { Accept: "application/json" } })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, body: j }; });
        })
        .then(function (res) {
          if (res.ok) {
            form.reset();
            form.country.value = "India";
            document.getElementById("applyBody").hidden = true;
            document.getElementById("applyDone").hidden = false;
            return;
          }
          if (res.status === 429) { setMsg("Too many attempts. Please wait a minute and try again."); return; }
          setMsg(erpError(res.body) || "Sorry, your application could not be submitted. Please check the details and try again.");
        })
        .catch(function () {
          setMsg("We couldn't reach our application system. Please try again, or email your CV to info@milestonealuminium.com.");
        })
        .then(function () { submitBtn.disabled = false; submitBtn.textContent = label; });
    });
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
