/* Contact form: posts to ERPNext, which creates a Lead and emails
   info@milestonealuminium.com (milestone.api.website_enquiry). */
(function () {
  "use strict";

  var SUBMIT_URL = "https://portal.milestonealu.com/api/method/milestone.api.website_enquiry";
  var FALLBACK = "info@milestonealuminium.com";

  var form = document.getElementById("enquiryForm");
  if (!form) return;
  var msg = document.getElementById("enquiryMsg");
  var btn = document.getElementById("enquirySubmit");

  function setMsg(text, ok) {
    msg.textContent = text || "";
    msg.classList.toggle("is-ok", !!ok);
  }

  function erpError(body) {
    var out = [];
    try {
      JSON.parse(body._server_messages || "[]").forEach(function (m) {
        try { m = JSON.parse(m).message || m; } catch (e) {}
        out.push(String(m));
      });
    } catch (e) {}
    var text = out.join(" ");
    return text ? (new DOMParser().parseFromString(text, "text/html").body.textContent || "").trim() : "";
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var f = form.elements;
    var name = f.name.value.trim(), email = f.email.value.trim(), message = f.message.value.trim();

    if (!name || !email || !message) return setMsg("Please fill in your name, email and project details.");
    if (!f.email.checkValidity()) return setMsg("Please enter a valid email address.");

    // Bots fill the hidden field: pretend it worked, send nothing.
    if (f.company_hp.value) { form.reset(); return setMsg("Thank you — your enquiry has been sent.", true); }

    var body = new URLSearchParams({
      name: name,
      email: email,
      phone: f.phone.value.trim(),
      enquiry_type: f.enquiry_type.value,
      message: message
    });

    var label = btn.firstChild.textContent;
    btn.disabled = true;
    btn.firstChild.textContent = "Sending… ";
    setMsg("");

    fetch(SUBMIT_URL, { method: "POST", body: body, credentials: "omit", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (b) { return { status: r.status, body: b }; });
      })
      .then(function (res) {
        if (res.status === 200 && res.body.message && res.body.message.status === "ok") {
          form.reset();
          return setMsg("Thank you — your enquiry has been sent. We'll get back to you within one business day.", true);
        }
        if (res.status === 429) return setMsg("Too many enquiries from your connection. Please try again later, or email " + FALLBACK + ".");
        setMsg(erpError(res.body) || "Sorry, your enquiry could not be sent. Please check the details and try again.");
      })
      .catch(function () {
        setMsg("We couldn't send your enquiry right now. Please email us at " + FALLBACK + ".");
      })
      .then(function () { btn.disabled = false; btn.firstChild.textContent = label; });
  });
})();
