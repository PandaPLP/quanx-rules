// Lei Resource Parser v1.0.0 (2026-12-19)
// Independent, dependency-free Quantumult X resource parser.
// No HTTP, persistence, logging, telemetry or executable input.
(function () {
  "use strict";
  const VERSION = "Lei parser v1.0.0";
  const NATIVE = /^(shadowsocks|vmess|vless|trojan|http|socks5|anytls|hysteria2|mieru)\s*=\s*([^,]+)(,.*)$/i;
  const META = /^(?:到期|重置|获取|流量)\s*[:：]/;
  const fail = message => { throw { leiError: message }; };
  const clean = value => {
    const s = String(value == null ? "" : value);
    if (!s || /[,\x00-\x1f\x7f]/.test(s) || s !== s.trim()) fail("invalid or unrepresentable field");
    return s;
  };
  const dec = s => { try { return decodeURIComponent(s); } catch (_) { fail("invalid URI encoding"); } };
  function b64(s) {
    s = s.replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(s) || s.replace(/=+$/, "").length % 4 === 1) fail("invalid base64");
    const table = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let n = 0, bits = 0, out = "";
    for (const c of s.replace(/=+$/, "")) {
      n = (n << 6) | table.indexOf(c); bits += 6;
      if (bits >= 8) { bits -= 8; out += "%" + ((n >> bits) & 255).toString(16).padStart(2, "0"); }
    }
    if (bits && (n & ((1 << bits) - 1))) fail("invalid base64 padding");
    return dec(out);
  }
  function endpoint(s) {
    const m = /^(\[[0-9a-f:.]+\]|[a-z0-9._-]+):(\d{1,5})$/i.exec(s.trim());
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 65535) fail("invalid endpoint");
    return { host: m[1], port: m[2] };
  }
  function domain(s) {
    return s.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(s);
  }
  function lines(s) {
    return s.replace(/^\uFEFF/, "").split(/\r?\n/).map(x => x.trim()).filter(x => x && !/^[#;]/.test(x));
  }
  function sections(s) {
    const result = Object.create(null); let current = "";
    for (const row of lines(s)) {
      const m = /^\[([a-z_]+)\]$/i.exec(row);
      if (m) { current = m[1].toLowerCase(); if (result[current]) fail("duplicate profile section"); result[current] = []; }
      else if (current) result[current].push(row);
    }
    return result;
  }
  function options(link) {
    const out = Object.create(null);
    const hash = String(link || "").split("#")[1] || "";
    for (const part of hash.split("&")) {
      const i = part.indexOf("=");
      if (i > 0) out[part.slice(0, i)] = dec(part.slice(i + 1));
    }
    return out;
  }
  function aliases(rows) {
    const map = Object.create(null);
    for (const row of rows || []) {
      if (!/^alias\s*=/i.test(row)) continue;
      const m = /^alias\s*=\s*\/([^/]+)\/([^/]+)\s*$/i.exec(row);
      if (!m || !domain(m[1]) || !domain(m[2])) fail("unsupported DNS alias");
      const a = m[1].toLowerCase(), b = m[2].toLowerCase();
      if (map[a] && map[a] !== b) fail("conflicting DNS aliases");
      map[a] = b;
    }
    function resolve(host) {
      let key = host.toLowerCase(), seen = Object.create(null);
      while (map[key]) {
        if (seen[key]) fail("DNS alias cycle");
        seen[key] = true; key = map[key];
      }
      return key;
    }
    Object.keys(map).forEach(resolve);
    return { map, resolve };
  }
  function native(row, alias, skipMeta) {
    const m = NATIVE.exec(row);
    if (!m) fail("unsupported native node");
    const ep = endpoint(m[2]);
    const tags = [...m[3].matchAll(/,\s*tag\s*=\s*([^,]+)(?=,|$)/gi)];
    if (tags.length !== 1) fail("native node needs one tag");
    const tag = clean(tags[0][1].trim());
    if (skipMeta && META.test(tag)) return null;
    const protocol = m[1].toLowerCase();
    // Only rewrite protocol families with a documented explicit TLS name.
    if (alias && alias.map[ep.host.toLowerCase()]) {
      const over = /,\s*over-tls\s*=\s*true\s*(?=,|$)/i.test(m[3]);
      const sniMatches = [...m[3].matchAll(/,\s*tls-host\s*=\s*([^,]+)(?=,|$)/gi)];
      const sni = sniMatches.length === 1 ? sniMatches[0] : null;
      if (/,(?:\s*)obfs\s*=/i.test(m[3]) || [...m[3].matchAll(/,\s*over-tls\s*=/gi)].length > 1) fail("ambiguous alias TLS options");
      if (!["anytls", "trojan", "http", "socks5", "mieru", "hysteria2"].includes(protocol)
          || (!over && protocol !== "hysteria2") || !sni || !domain(sni[1].trim()))
        fail("DNS alias requires supported TLS and explicit tls-host");
      return protocol + " = " + alias.resolve(ep.host) + ":" + ep.port + m[3];
    }
    return row;
  }
  function query(raw) {
    const q = Object.create(null);
    for (const x of raw.split("&")) {
      if (!x) continue;
      const k = x.indexOf("="), key = dec(k < 0 ? x : x.slice(0, k)), val = dec(k < 0 ? "" : x.slice(k + 1));
      if (Object.prototype.hasOwnProperty.call(q,key)) fail("duplicate URI option");
      q[key] = val;
    }
    return q;
  }
  function allowed(q, keys) {
    for (const k of Object.keys(q)) if (!keys.includes(k)) fail("unsupported URI option");
  }
  function entry(proto, ep, props, name) {
    endpoint(ep);
    return proto + " = " + ep + Object.keys(props).map(k => ", " + k + "=" + clean(props[k])).join("") + ", tag=" + clean(name || ep);
  }
  function splitAuth(s) {
    const i = s.lastIndexOf("@");
    if (i < 1) fail("URI requires credentials");
    return [s.slice(0, i), s.slice(i + 1)];
  }
  function tlsProps(q, props, host, nameField) {
    const sni = q.sni || q.peer || host;
    if (sni) props[nameField] = sni;
    if (q.allowInsecure && q.insecure && q.allowInsecure !== q.insecure) fail("conflicting TLS options");
    if (q.sni && q.peer && q.sni !== q.peer) fail("conflicting TLS names");
    const insecure = q.allowInsecure || q.insecure;
    if (insecure && !/^(0|1|true|false)$/.test(insecure)) fail("invalid TLS option");
    props["tls-verification"] = /^(1|true)$/.test(insecure || "") ? "false" : "true";
  }
  function ss(body, q, name) {
    allowed(q, ["plugin"]);
    let plain = body;
    if (!plain.includes("@")) plain = b64(plain);
    const [userinfo, host] = splitAuth(plain);
    let auth = dec(userinfo);
    if (!auth.includes(":")) auth = b64(auth);
    const i = auth.indexOf(":");
    if (i < 1) fail("invalid SS credentials");
    const props = { method: auth.slice(0, i), password: auth.slice(i + 1) };
    if (q.plugin) {
      const tokens = q.plugin.split(";"), plugin = tokens.shift(), p = Object.create(null);
      for (const t of tokens) { const j = t.indexOf("="); if (j > 0) p[t.slice(0,j)] = t.slice(j+1); else p[t] = "true"; }
      if (["obfs-local", "simple-obfs"].includes(plugin)) {
        allowed(p, ["obfs", "obfs-host"]);
        if (!["http","tls"].includes(p.obfs)) fail("unsupported SS obfs");
        props.obfs = p.obfs; if (p["obfs-host"]) props["obfs-host"] = p["obfs-host"];
      } else if (plugin === "v2ray-plugin") {
        allowed(p, ["mode", "host", "path", "tls"]);
        if (p.mode && p.mode !== "websocket") fail("unsupported SS plugin mode");
        props.obfs = p.tls === "true" ? "wss" : "ws";
        if (p.host) props["obfs-host"] = p.host;
        if (p.path) props["obfs-uri"] = p.path;
        if (p.tls === "true") props["tls-verification"] = "true";
        else if (p.tls) fail("unsupported SS plugin TLS");
      } else fail("unsupported SS plugin");
    }
    return entry("shadowsocks", host.replace(/\/$/, ""), props, name);
  }
  function vmess(body, q, name) {
    allowed(q, []);
    let v; try { v = JSON.parse(b64(body)); } catch (_) { fail("invalid VMess JSON"); }
    if (!v || typeof v !== "object" || Array.isArray(v)) fail("invalid VMess JSON");
    allowed(v, ["v","ps","add","port","id","aid","scy","net","type","host","path","tls","sni","alpn","fp","allowInsecure"]);
    if (v.fp || v.alpn || (v.type && v.type !== "none" && v.type !== "http")) fail("unsupported VMess parameters");
    if (v.tls && v.tls !== "tls") fail("unsupported VMess security");
    if (v.aid && String(v.aid) !== "0") fail("legacy VMess alterId not supported");
    const mode = v.net || "tcp", tls = v.tls === "tls", props = {method: v.scy || "auto", password:v.id};
    if (props.method === "auto") props.method = "aes-128-gcm";
    if (mode === "ws") props.obfs = tls ? "wss" : "ws";
    else if (mode === "tcp" && (!v.type || v.type === "none")) { if (tls) props.obfs = "over-tls"; else if (v.host || v.sni || v.path) fail("unexpected VMess TCP parameters"); }
    else if (mode === "tcp" && v.type === "http" && !tls) props.obfs = "http";
    else fail("unsupported VMess transport");
    if (tls) {
      if (v.sni && v.host && v.sni !== v.host) fail("separate TLS/WS names unsupported");
      tlsProps({sni:v.sni || v.host,allowInsecure:String(v.allowInsecure || "")},props,v.add,"obfs-host");
    } else if (v.host) props["obfs-host"] = v.host;
    if (v.path && ["ws","wss","http"].includes(props.obfs)) props["obfs-uri"] = v.path;
    return entry("vmess",String(v.add)+":"+v.port,props,name || v.ps);
  }
  function uri(row) {
    const m = /^([a-z][a-z0-9+.-]*):\/\/([^#]*)(?:#(.*))?$/i.exec(row);
    if (!m) fail("unsupported node format");
    const proto = m[1].toLowerCase(), name = dec(m[3] || "");
    const cut = m[2].indexOf("?"), body = cut < 0 ? m[2] : m[2].slice(0,cut), q = query(cut < 0 ? "" : m[2].slice(cut+1));
    if (proto === "ss") return ss(body,q,name);
    if (proto === "vmess") return vmess(body,q,name);
    if (proto === "ssr") {
      allowed(q, []);
      const decoded = b64(body), pos = decoded.indexOf("/?"), a = (pos < 0 ? decoded : decoded.slice(0,pos)).split(":");
      if (a.length !== 6) fail("unsupported SSR endpoint");
      const p = query(pos < 0 ? "" : decoded.slice(pos+2));
      allowed(p,["obfsparam","protoparam","remarks","group"]);
      const props = {method:a[3],password:b64(a[5]),"ssr-protocol":a[2],obfs:a[4]};
      if (p.obfsparam) props["obfs-host"] = b64(p.obfsparam);
      if (p.protoparam) props["ssr-protocol-param"] = b64(p.protoparam);
      return entry("shadowsocks", a[0]+":"+a[1], props, name || (p.remarks ? b64(p.remarks) : ""));
    }
    const [rawAuth, ep0] = splitAuth(body), auth = dec(rawAuth), ep = ep0.replace(/\/$/, ""), host = endpoint(ep).host;
    if (proto === "http" || proto === "https" || proto === "socks5" || proto === "socks5s") {
      allowed(q, ["sni","peer","allowInsecure","insecure"]);
      const i = rawAuth.indexOf(":"); if (i < 0) fail("proxy URI requires username:password");
      const props = {username:dec(rawAuth.slice(0,i)),password:dec(rawAuth.slice(i+1))};
      if (proto === "https" || proto === "socks5s") { props["over-tls"] = "true"; tlsProps(q,props,host,"tls-host"); }
      else if (Object.keys(q).length) fail("TLS options on plain proxy");
      return entry(proto.startsWith("http") ? "http" : "socks5",ep,props,name);
    }
    if (proto === "hy2" || proto === "hysteria2") {
      allowed(q,["sni","peer","allowInsecure","insecure","obfs","obfs-password"]);
      const props = {password:auth,"udp-relay":"true"}; tlsProps(q,props,host,"tls-host");
      if (q.obfs === "salamander" && q["obfs-password"]) props["salamander-password"] = q["obfs-password"];
      else if (q.obfs === "gecko" && q["obfs-password"]) props["gecko-password"] = q["obfs-password"];
      else if (q.obfs || q["obfs-password"]) fail("unsupported hysteria2 obfs");
      return entry("hysteria2",ep,props,name);
    }
    if (!["trojan","vless","anytls"].includes(proto)) fail("unsupported URI protocol");
    allowed(q,["security","type","sni","peer","host","path","allowInsecure","insecure","encryption","headerType","flow","pbk","sid"]);
    if ((q.encryption && q.encryption !== "none") || (q.headerType && q.headerType !== "none") || q.flow) fail("unsupported URI encryption/flow");
    const sec = q.security || (proto === "vless" ? "none" : "tls"), transport = q.type || "tcp";
    if (!["none","tls","reality"].includes(sec) || !["tcp","ws"].includes(transport)) fail("unsupported security/transport");
    if (proto !== "vless" && sec === "none") fail("TLS required");
    if (proto === "anytls" && transport !== "tcp") fail("unsupported AnyTLS transport");
    const props = {password:auth};
    if (proto === "vless") props.method = "none";
    if (transport === "ws") {
      props.obfs = sec === "none" ? "ws" : "wss";
      if (q.path) props["obfs-uri"] = q.path;
    } else if (q.path || q.host) fail("unexpected TCP transport options");
    if (sec !== "none") {
      const field = proto === "vless" || transport === "ws" ? "obfs-host" : "tls-host";
      if (transport === "tcp") {
        if (proto === "vless") props.obfs = "over-tls"; else props["over-tls"] = "true";
      }
      if (transport === "ws" && q.host && (q.sni || q.peer) && q.host !== (q.sni || q.peer)) fail("separate TLS/WS names unsupported");
      tlsProps({...q,sni:q.sni || q.peer || q.host},props,host,field);
      if (sec === "reality") {
        if (!q.pbk || !q.sid || !q.sni) fail("incomplete reality parameters");
        props["reality-base64-pubkey"] = q.pbk; props["reality-hex-shortid"] = q.sid;
      } else if (q.pbk || q.sid) fail("unexpected reality parameters");
    } else {
      if (q.sni || q.peer || q.pbk || q.sid || q.allowInsecure || q.insecure) fail("unexpected TLS parameters");
      if (q.host) props["obfs-host"] = q.host;
    }
    return entry(proto,ep,props,name);
  }
  function nodes(s, opt) {
    let profile = sections(s), rows = profile.server_local;
    if (!rows && !profile.server_remote && /^[A-Za-z0-9+/=_\-\s]+$/.test(s.trim())) {
      s = b64(s.trim()); profile = sections(s); rows = profile.server_local;
    }
    const full = !!rows;
    if (opt["lei-ytoo"] === "1" && !full) fail("expected full profile with [server_local]");
    if (!full && Object.keys(profile).length) fail("profile has no [server_local] nodes");
    rows = rows || lines(s);
    const alias = full ? aliases(profile.dns) : null;
    const output = [], seen = new Map();
    for (const row of rows) {
      const line = NATIVE.test(row) ? native(row, alias, full) : native(uri(row), null, full);
      if (line == null) continue;
      const tag = /,\s*tag\s*=\s*([^,]+)(?=,|$)/i.exec(line)[1].trim();
      if (seen.has(tag)) { if (seen.get(tag) === line) continue; fail("conflicting duplicate node tag"); }
      seen.set(tag,line); output.push(line);
    }
    if (!output.length) fail("no usable nodes");
    return output.join("\n");
  }
  function filters(s, opt, link) {
    const types = {"domain":"host","domain-suffix":"host-suffix","domain-keyword":"host-keyword","host":"host","host-suffix":"host-suffix","host-keyword":"host-keyword","ip-cidr":"ip-cidr","ip-cidr6":"ip6-cidr","ip6-cidr":"ip6-cidr","ip-asn":"ip-asn","geoip":"geoip","user-agent":"user-agent"};
    let policy = opt["lei-policy"];
    const path = String(link || "").split("#")[0];
    if (!policy && /^(https:\/\/raw\.githubusercontent\.com\/ddgksf2013\/Filter\/master\/Unbreak\.list|https:\/\/raw\.githubusercontent\.com\/VirgilClyne\/GetSomeFries\/main\/ruleset\/ASN\.China\.list)$/.test(path)) policy = "direct";
    if (!policy && path === "https://raw.githubusercontent.com/ConnersHua/RuleGo/master/Surge/Ruleset/Proxy.list") policy = "网络模式";
    const out = [];
    for (const line of lines(s)) {
      const row = line.replace(/\s+\/\/.*$/, "").trim().split(",").map(x => x.trim());
      const type = types[row[0].toLowerCase()];
      if (!type || !row[1]) fail("unsupported filter rule");
      const isIp = type === "ip-cidr" || type === "ip6-cidr";
      const allowDrop = opt["lei-no-resolve"] === "drop" || path === "https://raw.githubusercontent.com/ConnersHua/RuleGo/master/Surge/Ruleset/Proxy.list";
      // QX has no equivalent documented modifier; legacy RuleGo conversion
      // drops it. Only do so for the known source or explicit opt-in.
      if (isIp && allowDrop && /^no-resolve$/i.test(row[row.length - 1] || "")) row.pop();
      if (row.length > 3 || (row[2] && /^no-resolve$/i.test(row[2]))) fail("unsupported filter modifiers");
      const p = row[2] || policy;
      if (!p) fail("filter needs explicit policy (#lei-policy=...)");
      out.push(type + ", " + clean(row[1]) + ", " + clean(p));
    }
    if (!out.length) fail("no usable filters");
    return out.join("\n");
  }
  function rewrites(s) {
    // Native rewrite lists only. Never execute or convert downloaded JavaScript.
    const rows = lines(s), result = [];
    for (const row of rows) {
      if (/^hostname\s*=\s*[^=]+$/i.test(row) || /^\S+\s+url\s+\S+(?:\s+.+)?$/.test(row)) result.push(row);
      else fail("unsupported rewrite format; use original parser");
    }
    if (!result.some(x => /\s+url\s+/.test(x))) fail("no usable rewrites");
    return result.join("\n");
  }
  function parse(resource) {
    const s = String(resource.content || "").replace(/^\uFEFF/,"").trim();
    if (!s || s.length > 12*1024*1024) fail("empty or oversized response");
    if (/^\s*(?:<!doctype|<html|<\?xml|\{|\[\s*\{|403\b|404\b|502\b|access denied|forbidden)/i.test(s)) fail("response is not a supported resource");
    const opt = options(resource.link), type = String(resource.type || "").toLowerCase();
    if (type === "filter") return filters(s,opt,resource.link);
    if (type === "rewrite") return rewrites(s);
    if (type && type !== "server" && type !== "uri") fail("unsupported resource type");
    return nodes(s,opt);
  }
  // Exactly one completion; failure never returns an empty successful list or leaks input.
  let result;
  try { result = {content:parse($resource)}; }
  catch (e) {
    result = {error: VERSION + ": " + (e && typeof e.leiError === "string" ? e.leiError : "resource conversion failed")};
  }
  $done(result);
})();
