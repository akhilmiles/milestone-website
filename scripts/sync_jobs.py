#!/usr/bin/env python3
"""Copy published ERPNext (HRMS) Job Openings into jobs.json for the careers page.

Reads only ERPNext's public pages (/jobs and each job's detail page), so it
needs no API key and no change on the ERPNext server: whatever HR publishes
there (Publish on website + status Open) is what the website shows.

Usage: python3 scripts/sync_jobs.py [output-path]   (default: jobs.json)
"""
import html
import json
import re
import sys
import urllib.parse
import urllib.request

ERP_URL = "https://portal.milestonealu.com"
UA = "Mozilla/5.0 (compatible; careers-sync/1.0)"


def get(path):
    req = urllib.request.Request(urllib.parse.urljoin(ERP_URL + "/", path.lstrip("/")),
                                 headers={"User-Agent": UA, "Accept": "text/html"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def text(fragment):
    """Strip tags, unescape entities and collapse whitespace."""
    s = re.sub(r"<[^>]+>", " ", fragment or "")
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def list_routes():
    first = get("/jobs")
    m = re.search(r'data-no-of-pages="(\d+)"', first)
    pages = int(m.group(1)) if m else 1
    routes = []
    for page in range(1, max(pages, 1) + 1):
        doc = first if page == 1 else get("/jobs?page=%d" % page)
        # Each job card: <div id="{{ jo.route }}" name="card" ...>
        for route in re.findall(r'<div\s+id="([^"]+)"\s+name="card"', doc):
            route = html.unescape(route)
            if route not in routes:
                routes.append(route)
    return routes


def labelled(doc, label):
    """Value printed under an uppercase label on the job page, e.g. 'Location'."""
    m = re.search(r'text-uppercase"[^>]*>\s*' + re.escape(label) +
                  r'\s*</div>\s*<div class="font-weight-bold">(.*?)</div>', doc, re.S)
    return text(m.group(1)) if m else ""


def parse_job(route, doc):
    m = re.search(r'job_title=([^"&\s]+)"', doc)
    if not m:  # no Apply button: the opening is closed
        return None
    name = urllib.parse.unquote(html.unescape(m.group(1)))
    apply_href = html.unescape(re.search(r'href="([^"]*/new\?job_title=[^"]+)"', doc).group(1))

    title_m = re.search(r"<h1[^>]*>(.*?)</h1>", doc, re.S)
    head_m = re.search(r'<span class="font-weight-bold">[^<]*</span>\s*·\s*([^<]+)</div>', doc)

    desc = ""
    d = re.search(r"</div>\s*</div>\s*<p>(.*?)</p>\s*<!-- Mobile Apply Now Button -->", doc, re.S)
    if d:
        desc = d.group(1).strip()
        if desc.startswith("&lt;"):  # rendered escaped by the template engine
            desc = html.unescape(desc)

    return {
        "name": name,
        "job_title": text(title_m.group(1)) if title_m else name,
        "department": labelled(doc, "Department"),
        "location": labelled(doc, "Location"),
        "employment_type": labelled(doc, "Employment Type"),
        "salary": labelled(doc, "Salary Range"),
        "closes_on": labelled(doc, "Closes On"),
        "posted": text(head_m.group(1)) if head_m else "",
        "description": desc,
        "url": urllib.parse.urljoin(ERP_URL + "/", route.lstrip("/")),
        "apply_url": urllib.parse.urljoin(ERP_URL + "/", apply_href),
    }


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "jobs.json"
    jobs = []
    for route in list_routes():
        job = parse_job(route, get("/" + route.lstrip("/")))
        if job:
            jobs.append(job)
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"source": ERP_URL + "/jobs", "jobs": jobs}, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("%d job opening(s) written to %s" % (len(jobs), out))


if __name__ == "__main__":
    main()
