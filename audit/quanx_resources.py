#!/usr/bin/env python3
"""Read-only, best-effort audit of public Quantumult X profile dependencies."""
import argparse
import concurrent.futures
import hashlib
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ALLOWED_HOSTS = {
    "raw.githubusercontent.com", "github.com", "gist.githubusercontent.com",
    "ddgksf2013.top", "cdn.jsdelivr.net",
}
MAX_BYTES = 16 * 1024 * 1024
RULE = re.compile(r"^(?:host(?:-suffix|-keyword|-wildcard)?|domain(?:-suffix|-keyword|-set)?|ip(?:6)?-cidr(?:6)?|ip-asn|geoip|user-agent|url-regex|process-name|and|or|not|final)\s*,", re.I)
REWRITE = re.compile(r"\surl(?:-and-header)?\s+\S+", re.I)
SCRIPT = re.compile(r"\surl(?:-and-header)?\s+script-[\w-]+\s+(https://[^\s,;]+)", re.I)
HOSTNAME = re.compile(r"^\s*hostname\s*=\s*(.+)$", re.I)
MAX_SCRIPTS = 60
SCHEMA = 1


def safe_url(url):
    try:
        u = urllib.parse.urlsplit(url)
        return (u.scheme == "https" and u.hostname in ALLOWED_HOSTS
                and u.port in (None, 443) and not u.username and not u.password
                and not u.query and not u.fragment)
    except ValueError:
        return False


class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not safe_url(newurl):
            raise ValueError("redirect outside public allowlist")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def profile_resources(profile):
    section = ""
    result = {}
    for line in profile.splitlines():
        line = line.strip()
        if not line or line.startswith(("#", ";", "//")):
            continue
        if line.startswith("[") and line.endswith("]"):
            section = line[1:-1].lower()
        elif section in ("filter_remote", "rewrite_remote") and line.startswith("https://"):
            fields = [x.strip() for x in line.split(",")]
            settings = dict(x.split("=", 1) for x in fields[1:] if "=" in x)
            if settings.get("enabled", "true").strip().lower() == "false":
                continue
            url = fields[0]
            if not safe_url(url):
                raise ValueError("enabled resource URL is not an approved public URL")
            kind = "filter" if section == "filter_remote" else "rewrite"
            if kind == "rewrite" and urllib.parse.urlsplit(url).path.endswith(".js"):
                kind = "script"
            result[url] = {"kind": kind, "tag": settings.get("tag", kind).strip()}
        elif section == "general" and line.startswith("resource_parser_url"):
            url = line.split("=", 1)[1].strip()
            if not safe_url(url):
                raise ValueError("resource parser URL is not an approved public URL")
            result[url] = {"kind": "script", "tag": "resource parser"}
    if not result:
        raise ValueError("no enabled public resources in profile")
    return result


def parse_content(raw, kind, content_type=""):
    if not raw or len(raw) > MAX_BYTES:
        raise ValueError("empty or oversized response")
    body = raw.decode("utf-8-sig", errors="strict")
    if "text/html" in content_type.lower() or re.search(r"^\s*<(?:!doctype\s+html|html|head|body)\b", body, re.I):
        raise ValueError("HTML page instead of rule/script")
    if "\x00" in body:
        raise ValueError("binary response")
    # A JS resource can contain commented example directives (inspect, never execute).
    lines = [s.strip() for s in body.splitlines()]
    active = [s for s in lines if s and not s.startswith(("#", ";", "//", "*", "/*"))]
    if kind == "script" and not re.search(r"\b(?:function|const|let|var|import|export)\b|=>|\$done\s*\(", body):
        raise ValueError("no recognizable JavaScript content")
    count = sum(bool(RULE.match(s) or (kind == "rewrite" and REWRITE.search(s))) for s in active)
    if kind != "script" and not count:
        raise ValueError("no recognized rule rows")
    hosts = set()
    refs = set()
    blocked_refs = 0
    if kind in ("rewrite", "script"):
        for line in active:
            host = HOSTNAME.match(line)
            if host:
                hosts.update(x.strip().lower() for x in host.group(1).split(",")
                             if x.strip() and re.fullmatch(r"-?[\w.*-]+", x.strip()))
            for match in SCRIPT.finditer(line):
                url = match.group(1)
                if safe_url(url):
                    refs.add(url)
                else:
                    blocked_refs += 1
    return {"sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw),
            "rules": count if kind != "script" else None, "hosts": sorted(hosts),
            "script_refs": sorted(refs), "blocked_refs": blocked_refs}


def fetch(url, kind):
    if not safe_url(url):
        raise ValueError("URL not approved")
    opener = urllib.request.build_opener(SafeRedirect())
    request = urllib.request.Request(url, headers={"User-Agent": "QuanX-Resource-Audit/1.0"})
    last = None
    for attempt in range(3):
        try:
            with opener.open(request, timeout=15) as response:
                raw = response.read(MAX_BYTES + 1)
                return parse_content(raw, kind, response.headers.get("Content-Type", ""))
        except urllib.error.HTTPError as exc:
            last = f"HTTP {exc.code}"
            if exc.code not in (408, 429, 500, 502, 503, 504):
                break
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last = type(exc).__name__
        except (UnicodeError, ValueError) as exc:
            last = str(exc) if isinstance(exc, ValueError) else "invalid UTF-8"
            break
        if attempt < 2:
            time.sleep(2 ** attempt)
    raise ValueError(last or "fetch failed")


def compare(before, now, kind):
    changes = []
    if before is None:
        return changes
    old_count, new_count = before.get("rules"), now.get("rules")
    if old_count and new_count is not None and abs(new_count - old_count) >= max(20, old_count * .20):
        changes.append(f"rule count {old_count} -> {new_count} (>=20% and >=20 rows)")
    old_hosts, new_hosts = set(before.get("hosts", [])), set(now["hosts"])
    expanded = sorted({x for x in new_hosts - old_hosts if not x.startswith("-")})
    removed_exclusions = sorted({x for x in old_hosts - new_hosts if x.startswith("-")})
    if expanded:
        changes.append("MITM hosts added: " + ", ".join(expanded))
    if removed_exclusions:
        changes.append("MITM exclusions removed: " + ", ".join(removed_exclusions))
    refs = sorted(set(now["script_refs"]) - set(before.get("script_refs", [])))
    if refs:
        changes.append("new script dependencies: " + ", ".join(refs))
    if kind == "script" and before["sha256"] != now["sha256"]:
        changes.append("script content changed (SHA-256); manual review, not proof of compromise")
    return changes


def scan(resources, previous, downloader=fetch):
    old = previous.get("resources", {})
    entries = {}
    queue = dict(resources)
    while queue:
        batch = queue
        queue = {}
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            futures = {pool.submit(downloader, url, meta["kind"]): (url, meta)
                       for url, meta in batch.items()}
            for future in concurrent.futures.as_completed(futures):
                url, meta = futures[future]
                prior = old.get(url, {})
                entry = {**meta, "last_good": prior.get("last_good"), "changes": [], "error": None}
                try:
                    now = future.result()
                    entry["changes"] = compare(entry["last_good"], now, meta["kind"])
                    entry["last_good"] = now
                    if now["blocked_refs"]:
                        entry["error"] = "one or more script URLs outside public allowlist; not fetched"
                except Exception as exc:
                    entry["error"] = str(exc) if isinstance(exc, ValueError) else type(exc).__name__
                # On parent failure, retain and recheck the last-known dependency set.
                for ref in (entry["last_good"] or {}).get("script_refs", []):
                    if ref not in resources and ref not in entries and ref not in batch and ref not in queue:
                        if len(set(resources) | set(entries) | set(batch) | set(queue)) >= MAX_SCRIPTS:
                            entry["error"] = "dependency limit reached; audit incomplete"
                        elif safe_url(ref):
                            queue[ref] = {"kind": "script", "tag": "rewrite dependency"}
                entry["new_error"] = bool(entry["error"] and entry["error"] != prior.get("error"))
                entry["recovered"] = bool(prior.get("error") and not entry["error"])
                entries[url] = entry
    return entries


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--profile", type=Path, required=True)
    cli.add_argument("--previous", type=Path)
    cli.add_argument("--output", type=Path, required=True)
    args = cli.parse_args()
    previous = {}
    if args.previous and args.previous.exists():
        previous = json.loads(args.previous.read_text())
        if previous.get("schema") != SCHEMA or not isinstance(previous.get("resources"), dict):
            raise ValueError("previous audit snapshot incompatible")
    entries = scan(profile_resources(args.profile.read_text()), previous)
    status = "needs_review" if any(x["error"] or x["changes"] for x in entries.values()) else "no_new_findings"
    report = {"schema": SCHEMA, "checked_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
              "baseline_created": not bool(previous), "result": status, "resources": entries}
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "state.json").write_text(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n")
    lines = ["# QuanX public resource audit", "", f"Result: **{status}**",
             f"Baseline: {'initial observation (not safety certification)' if not previous else 'compared with prior snapshot'}",
             f"Checked: {len(entries)} resources; {sum(bool(x['error']) for x in entries.values())} incomplete/failed.", "",
             "Only public resources; no scripts executed; no configuration changes.",
             "Hostname and script extraction is static and best-effort; client effectiveness is not tested.", ""]
    for url, entry in sorted(entries.items()):
        if entry["error"] or entry["changes"] or entry["recovered"]:
            lines.append(f"- {entry['tag']} — {url}")
            if entry["error"]:
                lines.append(f"  - {'New' if entry['new_error'] else 'Persistent'}: {entry['error']}")
            if entry["recovered"]:
                lines.append("  - Recovered")
            lines.extend("  - " + c for c in entry["changes"])
    (args.output / "report.md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
