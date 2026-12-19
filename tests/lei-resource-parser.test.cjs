const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname,"../quanx/parsers/lei-resource-parser-v1.js"),"utf8");
const script = new vm.Script(source);
const b64 = s => Buffer.from(s).toString("base64url");
function run(content, type="server",link="https://fixture.example.invalid/sub") {
  let calls = 0, output;
  script.runInNewContext({$resource:{content,type,link},$done(r){calls++;output=r;}},{timeout:3000});
  assert.equal(calls,1);
  assert.equal(Object.hasOwn(output,"content") !== Object.hasOwn(output,"error"),true);
  return output;
}
function success(s,type,link) {const r=run(s,type,link);assert.ok(r.content,r.error);return r.content;}
function error(s,type,link) {const r=run(s,type,link);assert.ok(r.error);assert.ok(!r.error.includes("fixture-secret"));return r.error;}
const line = (name="Node",host="original.example.invalid",port=1234) =>
  "anytls = "+host+":"+port+", password=fixture-secret, over-tls=true, tls-host=certificate.example.invalid, fast-open=false, udp-relay=true, tag="+name;
const profile = (rows, aliases, extras="") => "[general]\nserver_check_url=http://example.invalid\n[policy]\nstatic=unwanted, DIRECT\n[server_remote]\n[server_local]\n"+rows.join("\n")+"\n[dns]\nserver=1.1.1.1\n"+aliases.join("\n")+"\n[filter_local]\nfinal, reject\n[rewrite_local]\n^https://example.invalid url reject\n[mitm]\nhostname = *"+extras;
const marker="https://fixture.example.invalid/sub#lei-ytoo=1";
test("YToo-shaped profile: 91 entries -> 87 real nodes, 4 aliases, no unrelated sections",()=>{
  const hosts=["entry-a","entry-b","entry-c","entry-d"].map(x=>x+".example.invalid");
  const rows=["到期: 2099-01-01","重置: 2099-01-01","获取: test","流量: 1 GB / 2 GB"].map(x=>line(x,hosts[0]));
  for(let i=0;i<87;i++)rows.push(line("🇯🇵 fixture "+i,hosts[i%4],12000+i));
  const alias=hosts.map((x,i)=>"alias=/"+x+"/target-"+i+".example.invalid");
  const out=success(profile(rows,alias),"server",marker).split("\n");
  assert.equal(out.length,87);
  for(let i=0;i<87;i++)assert.equal(out[i],line("🇯🇵 fixture "+i,"target-"+i%4+".example.invalid",12000+i));
});
test("refresh uses new target without cache",()=>{
  const a=profile([line()],["alias=/original.example.invalid/v1.example.invalid"]);
  const b=profile([line("New")],["alias=/original.example.invalid/v2.example.invalid"]);
  assert.equal(success(a,"server",marker),line("Node","v1.example.invalid"));
  assert.equal(success(b,"server",marker),line("New","v2.example.invalid"));
});
test("alias chains and case-insensitive names",()=>assert.equal(success(profile([line()],["alias=/ORIGINAL.example.invalid/intermediate.example.invalid","alias=/intermediate.example.invalid/final.example.invalid"])),line("Node","final.example.invalid")));
test("does not alter TLS host, port, password or options",()=>assert.equal(success(profile([line()],["alias=/original.example.invalid/target.example.invalid"])),line("Node","target.example.invalid")));
test("unmatched alias leaves native node intact",()=>assert.equal(success(profile([line()],["alias=/different.example.invalid/new.example.invalid"])),line()));
test("cycle rejected",()=>error(profile([line()],["alias=/original.example.invalid/x.example.invalid","alias=/x.example.invalid/original.example.invalid"])));
test("conflicting alias rejected",()=>error(profile([line()],["alias=/original.example.invalid/a.example.invalid","alias=/original.example.invalid/b.example.invalid"])));
test("wildcard alias rejected",()=>error(profile([line()],["alias=/*.example.invalid/a.example.invalid"])));
test("alias without TLS name rejected",()=>error(profile([line().replace(", tls-host=certificate.example.invalid","")],["alias=/original.example.invalid/a.example.invalid"])));
test("duplicate SNI rejected",()=>error(profile([line().replace(", fast-open",", tls-host=other.example.invalid, fast-open")],["alias=/original.example.invalid/a.example.invalid"])));
test("YToo marker rejects plain response",()=>error(line(),"server",marker));
test("full profile with no alias preserves node",()=>assert.equal(success(profile([line()],[]),"server",marker),line()));
test("empty or metadata-only profile rejected",()=>{error(profile([],[]));error(profile([line("到期: 2099-01-01")],[]));});
test("no node section rejected, never import full profile",()=>error("[general]\nserver_check_timeout=3000\n[server_remote]\nhttps://example.invalid"));
test("duplicate section rejected",()=>error(profile([line()],[])+"\n[server_local]\n"+line()));
test("native list preserved including BOM and CRLF",()=>assert.equal(success("\uFEFF# Comment\r\n"+line()+"\r\n"),line()));
test("native all documented protocols passed unchanged",()=>{
  const rows=["shadowsocks","vmess","vless","trojan","http","socks5","anytls","hysteria2","mieru"].map(p=>line(p).replace("anytls",p));
  assert.equal(success(rows.join("\n")),rows.join("\n"));
});
test("native invalid endpoint rejected",()=>error(line().replace(":1234",":99999")));
test("native duplicate tags fail closed",()=>error(line()+"\n"+line("Node","new.example.invalid")));
test("exact duplicate nodes collapse",()=>assert.equal(success(line()+"\n"+line()),line()));
test("base64 native and profile",()=>{
  assert.equal(success(b64(line())),line());
  assert.equal(success(b64(profile([line()],[])),"server",marker),line());
});
test("SS SIP002 and legacy full base64",()=>{
  const a=success("ss://"+b64("aes-128-gcm:fixture-secret")+"@example.invalid:443#HK");
  assert.equal(a,"shadowsocks = example.invalid:443, method=aes-128-gcm, password=fixture-secret, tag=HK");
  assert.equal(success("ss://"+b64("aes-128-gcm:fixture-secret@example.invalid:443")+"#HK"),a);
});
test("SS simple-obfs plugin",()=>assert.match(success("ss://"+b64("aes-128-gcm:fixture-secret")+"@example.invalid:443?plugin=obfs-local%3Bobfs%3Dhttp%3Bobfs-host%3Dexample.invalid#HK"),/obfs=http, obfs-host=example.invalid/));
test("SS unknown plugin rejected",()=>error("ss://"+b64("aes-128-gcm:fixture-secret")+"@example.invalid:443?plugin=unknown"));
test("SSR URI",()=>assert.match(success("ssr://"+b64("example.invalid:443:auth_chain_b:chacha20:tls1.2_ticket_fastauth:"+b64("fixture-secret")+"/?remarks="+b64("SSR"))),/ssr-protocol=auth_chain_b.*tag=SSR/));
const vmess = v=> "vmess://"+b64(JSON.stringify({v:"2",ps:"VM",add:"example.invalid",port:443,id:"00000000-0000-4000-8000-000000000001",aid:"0",net:"ws",type:"none",tls:"tls",host:"example.invalid",path:"/ws",...v}));
test("VMess TLS websocket",()=>assert.match(success(vmess({})),/obfs=wss.*tls-verification=true.*obfs-uri=\/ws, tag=VM/));
test("VMess unsupported gRPC rejected",()=>error(vmess({net:"grpc"})));
test("VMess conflicting TLS and websocket names rejected",()=>error(vmess({sni:"other.example.invalid"})));
test("VLESS TLS TCP",()=>assert.match(success("vless://00000000-0000-4000-8000-000000000001@example.invalid:443?security=tls&type=tcp&sni=certificate.example.invalid#JP"),/method=none, obfs=over-tls.*obfs-host=certificate.example.invalid.*tls-verification=true/));
test("VLESS unsupported flow rejected",()=>error("vless://fixture-secret@example.invalid:443?security=tls&flow=xtls-rprx-vision"));
test("Trojan TLS and WSS",()=>{
  assert.match(success("trojan://fixture-secret@example.invalid:443?sni=certificate.example.invalid#T"),/over-tls=true.*tls-host=certificate.example.invalid.*tls-verification=true/);
  assert.match(success("trojan://fixture-secret@example.invalid:443?type=ws&host=certificate.example.invalid&path=%2Fws#T"),/obfs=wss.*obfs-uri=\/ws.*obfs-host=certificate.example.invalid/);
});
test("AnyTLS and Hysteria2",()=>{
  assert.match(success("anytls://fixture-secret@example.invalid:443?sni=certificate.example.invalid#A"),/^anytls = .*tls-host=certificate.example.invalid/);
  assert.match(success("hy2://fixture-secret@example.invalid:443?obfs=salamander&obfs-password=fixture-obfs#H"),/^hysteria2 = .*salamander-password=fixture-obfs/);
});
test("HTTP(S), SOCKS5(S) with credentials",()=>{
  assert.match(success("https://user:fixture-secret@example.invalid:443#HTTP"),/^http = .*over-tls=true.*tls-verification=true/);
  assert.match(success("socks5://user:fixture-secret@example.invalid:1080#S"),/^socks5 = .*username=user, password=fixture-secret/);
});
test("explicit insecure option preserved; defaults to verify",()=>assert.match(success("trojan://fixture-secret@example.invalid:443?allowInsecure=1#T"),/tls-verification=false/));
test("conflicting security options rejected",()=>error("trojan://fixture-secret@example.invalid:443?allowInsecure=1&insecure=0"));
test("bad URI escape and delimiter injection rejected",()=>{
  error("trojan://fixture-secret@example.invalid:443#%GG");
  error("trojan://fixture-secret@example.invalid:443#name%2C%20tag%3DInjected");
  error("trojan://fixture-secret%0Ainjected@example.invalid:443#name");
});
test("mixed URI and native through base64",()=>assert.equal(success(b64(line()+"\n"+"trojan://fixture-secret@example.invalid:443#T")).split("\n").length,2));
test("unsupported mixed subscription fails, no partial success",()=>error(line()+"\nunsupported://something"));
test("HTML JSON 403 empty and malformed inputs fail with sanitized diagnostic",()=>{
  for(const x of ["<html>fixture-secret</html>",'{"error":"fixture-secret"}',"403 forbidden","", "not a subscription", "====", "proxies:\n  - name: fixture-secret"])error(x);
});
test("filter native and known upstream bare format",()=>{
  assert.equal(success("HOST-SUFFIX,example.invalid,reject","filter"),"host-suffix, example.invalid, reject");
  assert.equal(success("DOMAIN,example.invalid\nDOMAIN-SUFFIX,other.example.invalid","filter","https://raw.githubusercontent.com/ddgksf2013/Filter/master/Unbreak.list"),"host, example.invalid, direct\nhost-suffix, other.example.invalid, direct");
  assert.equal(success("IP-ASN,1234 // fixture comment","filter","https://raw.githubusercontent.com/VirgilClyne/GetSomeFries/main/ruleset/ASN.China.list"),"ip-asn, 1234, direct");
  assert.equal(success("DOMAIN,example.invalid","filter","https://fixture.example.invalid/#lei-policy=reject"),"host, example.invalid, reject");
});
test("filter with unsafe ambiguity rejects, not default direct",()=>{error("DOMAIN,example.invalid","filter");error("IP-CIDR,1.2.3.0/24,proxy,no-resolve","filter");});
test("native rewriting passed and script not executed",()=>{
  const s="^https://example.invalid/a url reject\nhostname = example.invalid";
  assert.equal(success(s,"rewrite"),s);
  error("$done({content: 'fixture-secret'})","rewrite");
});
test("unknown type and completely empty response rejected",()=>{error(line(),"unknown");error("");});
test("RuleGo no-resolve converted only for known source or explicit consent",()=>{
  assert.equal(success("IP-CIDR,192.0.2.0/24,no-resolve","filter","https://raw.githubusercontent.com/ConnersHua/RuleGo/master/Surge/Ruleset/Proxy.list"),"ip-cidr, 192.0.2.0/24, 网络模式");
  assert.equal(success("IP-CIDR6,2001:db8::/32,proxy,no-resolve","filter","https://fixture.example.invalid/#lei-no-resolve=drop"),"ip6-cidr, 2001:db8::/32, proxy");
});
