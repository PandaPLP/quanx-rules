const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const script = fs.readFileSync(path.join(__dirname, "../loon/JTC-SignIn.js"), "utf8");
const plugin = fs.readFileSync(path.join(__dirname, "../loon/JTC-SignIn.plugin"), "utf8");
const KEY = "PandaPLP.JTC.SignIn.v1", DAY = KEY + ".attemptDay";
const LOGIN = "https://www.jslife.com.cn/wxhttp/weixin/xcx/get_openid_by_code";
const BASE = "https://mbr.jparking.cn/member-core-gateway/integral/v2/";
const a = {token:"dummy-token-xyz",userId:"dummy-user-xyz",openId:"dummy-open-xyz"};
const testPhone = "12345678901";
const show = (s, n = 0) => ({code:0, data:{signArea:{signStatus:s},infoArea:{userIntegral:n}}});
const ok = {code:"0", data:{integralValue:5}};
function store() { return new Map([[KEY, JSON.stringify(a)]]); }
function login(body, url=LOGIN, status=200) {
  return {$request:{url,headers:{"User-Agent":"Test actual UA"}},$response:{status,body:JSON.stringify(body)}};
}
async function run({db=new Map(), ctx={}, responses=[], action="daily", failWrite=false, onRequest}={}) {
  const calls=[], notices=[], logs=[], completed=[];
  const env={
    $argument:action,
    $persistentStore:{
      read:k=>db.get(k),
      write:(v,k)=>{if(failWrite) return false; if(v===undefined) db.delete(k); else db.set(k,v); return true;}
    },
    $httpClient:{post:(options,cb)=>{
      calls.push(options);
      if(onRequest) onRequest(options, calls.length);
      const answer=responses[calls.length-1];
      if(!answer) throw Error("unexpected request");
      if(answer.error) cb(answer.error,null,null);
      else cb(null,{status:answer.http||200},typeof answer.raw==="string"?answer.raw:JSON.stringify(answer.data));
    }},
    $notification:{post:(...v)=>notices.push(v.join(" "))},
    $done:(...v)=>completed.push(v),
    console:{log:(...v)=>logs.push(v.join(" "))},
    ...ctx
  };
  await vm.runInNewContext(script,env);
  assert.equal(completed.length,1);
  if(ctx.$request) assert.equal(JSON.stringify(completed[0]),"[{}]");
  else assert.equal(JSON.stringify(completed[0]),"[]");
  const audit = notices.join(" ") + logs.join(" ");
  for(const secret of [...Object.values(a),testPhone,"dummy-new-token"]) assert.ok(!audit.includes(secret));
  for(const options of calls){
    assert.ok([BASE+"show/query",BASE+"task/receive"].includes(options.url));
    assert.equal(options["auto-redirect"],false);
    assert.equal(options["auto-cookie"],false);
    assert.equal(options.insecure,false);
    assert.equal(options.timeout,12000);
  }
  return {db,calls,notices,logs};
}
const answer=data=>({data});
const receiveCount=r=>r.calls.filter(x=>x.url.endsWith("/task/receive")).length;
test("plugin routes and schedule",()=>{
  assert.match(plugin,/schedule = input,"0 8 \* \* \*"/);
  assert.match(plugin,/hostname = www\.jslife\.com\.cn\s*$/);
  assert.equal((plugin.match(/\/main\/loon\/JTC-SignIn\.js/g)||[]).length,4);
  assert.match(plugin,/requires_body=true/);
  assert.match(plugin,/cron \$\{schedule\}/);
  assert.match(plugin,/enable=\$\{daily\}/);
  assert.match(plugin,/enable=\$\{capture\}/);
  assert.match(plugin,/generic then script/);
});
for(const container of ["obj","data","result","top"]){
  test("capture "+container+" without network or phone storage",async()=>{
    const hit={...a,telephone:testPhone};
    const r=await run({ctx:login(container==="top"?hit:{[container]:hit})});
    assert.equal(r.calls.length,0);
    assert.equal(JSON.parse(r.db.get(KEY)).token,a.token);
    assert.equal(JSON.parse(r.db.get(KEY)).ua,"Test actual UA");
    assert.ok(!r.db.get(KEY).includes(testPhone));
    assert.match(r.notices[0],/登录态已保存/);
  });
}
test("capture aliases",async()=>{
  const r=await run({ctx:login({obj:{token:a.token,user_id:42,serviceId:a.openId}})});
  assert.equal(JSON.parse(r.db.get(KEY)).userId,"42");
});
for(const [label,body,url,http] of [
  ["wrong host",a,LOGIN.replace("www.jslife.com.cn","example.invalid"),200],
  ["wrong path",a,LOGIN+"/other",200],["insecure URL",a,LOGIN.replace("https:","http:"),200],
  ["failed HTTP",a,LOGIN,403],["missing identity",{token:a.token},LOGIN,200],
  ["invalid header",{...a,token:"bad\r\nheader"},LOGIN,200],
  ["explicit login failure",{...a,success:false},LOGIN,200]
]){
  test("capture ignores "+label,async()=>{
    const r=await run({ctx:login(body,url,http)});
    assert.equal(r.db.has(KEY),false);assert.equal(r.calls.length,0);
  });
}
test("new account does not overwrite old account",async()=>{
  const db=store(); const r=await run({db,ctx:login({...a,userId:"other"})});
  assert.deepEqual(JSON.parse(db.get(KEY)),a);assert.match(r.notices[0],/不同账号/);
});
test("same account refreshes token, keeps daily lock",async()=>{
  const db=store();db.set(DAY,"2026-12-25");
  const r=await run({db,ctx:login({...a,token:"dummy-new-token"},LOGIN+"?code=dummy")});
  assert.equal(JSON.parse(r.db.get(KEY)).token,"dummy-new-token");
  assert.equal(db.get(DAY),"2026-12-25");
});
test("no stored login no network",async()=>{const r=await run();assert.equal(r.calls.length,0);assert.match(r.notices[0],/未获取/);});
test("already signed only one query and zero balance shown",async()=>{
  const r=await run({db:store(),responses:[answer(show(true))]});
  assert.equal(r.calls.length,1);assert.match(r.notices[0],/今日已签到.*停车币：0/);
});
for(const s of [null,undefined,"",2,"unknown",{}]){
  test("ambiguous sign status "+String(s),async()=>{
    const r=await run({db:store(),responses:[answer(show(s))]});
    assert.equal(receiveCount(r),0);assert.match(r.notices[0],/无法识别/);
  });
}
test("successful daily workflow only allows T00 exact payload",async()=>{
  const db=store();
  const r=await run({db,responses:[answer(show(false,3)),answer(ok),answer(show("已签到",8))]});
  assert.equal(r.calls.length,3);assert.equal(receiveCount(r),1);
  assert.deepEqual(JSON.parse(r.calls[0].body),{userId:a.userId,openId:a.openId,h5Source:"WX_XCX_JTC",reqVersion:"V2.0"});
  assert.deepEqual(JSON.parse(r.calls[1].body),{userId:a.userId,openId:a.openId,taskNo:"T00",reqSource:"WX_XCX_JTC",platformType:"WX_XCX_JTC",osType:"IOS",token:a.token});
  assert.match(r.notices[0],/签到成功.*停车币：8/);assert.match(db.get(DAY),/^\d{4}-\d{2}-\d{2}$/);
});
for(const [label,resp] of [
  ["timeout",{error:"dummy-token-xyz"}],["redirect",{http:302,data:ok}],["bad JSON",{raw:"not JSON"}],
  ["auth",{data:{code:"SYT0999"}}],["risk",{data:{code:"0",msg:"风控"}}],
  ["business error",{data:{code:7,success:true}}],["rejected",{http:500,data:ok}]
]){
  test("query failure: "+label,async()=>{
    const r=await run({db:store(),responses:[resp]});
    assert.equal(receiveCount(r),0);assert.equal(r.calls.length,1);
  });
  test("submit failure and same-day duplicate protection: "+label,async()=>{
    const db=store();const r=await run({db,responses:[answer(show(0)),resp]});
    assert.equal(receiveCount(r),1);assert.equal(r.calls.length,2);assert.doesNotMatch(r.notices[0],/签到成功/);
    const repeated=await run({db,responses:[answer(show(false))]});
    assert.equal(receiveCount(repeated),0);assert.match(repeated.notices[0],/已提交过/);
  });
}
test("confirm fails without false success",async()=>{
  const r=await run({db:store(),responses:[answer(show(false)),answer(ok),{error:"dummy-token-xyz"}]});
  assert.equal(receiveCount(r),1);assert.match(r.notices[0],/未确认/);
});
test("confirm still not signed",async()=>{
  const r=await run({db:store(),responses:[answer(show(false)),answer(ok),answer(show(false,5))]});
  assert.match(r.notices[0],/待核实/);
});
test("write failure prevents submission",async()=>{
  const r=await run({db:store(),failWrite:true,responses:[answer(show(false))]});
  assert.equal(receiveCount(r),0);assert.match(r.notices[0],/无法记录/);
});
test("login changed during query stops submission",async()=>{
  const db=store();
  const r=await run({db,responses:[answer(show(false))],onRequest:()=>db.set(KEY,JSON.stringify({...a,token:"dummy-new-token"}))});
  assert.equal(receiveCount(r),0);assert.match(r.notices[0],/已变化/);
});
test("clear only own login not daily lock nor other plugin",async()=>{
  const db=store();db.set(DAY,"2026-12-25");db.set("other-plugin","keep");
  const r=await run({db,action:"clear"});
  assert.equal(db.has(KEY),false);assert.equal(db.get(DAY),"2026-12-25");assert.equal(db.get("other-plugin"),"keep");
  assert.equal(r.calls.length,0);assert.match(r.notices[0],/已清除/);
});
test("unknown action does not send network request",async()=>{
  const r=await run({db:store(),action:"unknown"});assert.equal(r.calls.length,0);
});
