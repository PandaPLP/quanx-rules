/* JTC SignIn 1.0.0 — independent, minimal implementation based on the
 * login and daily-check-in API shape supplied by the user.
 * No account data, device identifiers, location, or telemetry are bundled.
 * Loon runtime only. Use only with your own account and if permitted.
 */
(async function () {
  "use strict";
  const KEY = "PandaPLP.JTC.SignIn.v1";
  const DAY = KEY + ".attemptDay";
  const LOGIN = /^https:\/\/www\.jslife\.com\.cn\/wxhttp\/weixin\/xcx\/get_openid_by_code(?:\?|$)/;
  const BASE = "https://mbr.jparking.cn/member-core-gateway/integral/v2/";
  const SOURCE = "WX_XCX_JTC";
  const capture = typeof $request !== "undefined";

  function notify(title, detail) {
    console.log("[捷停车] " + title);
    try { $notification.post("捷停车", title, detail || ""); } catch (_) {}
  }
  function parse(body) {
    if (typeof body !== "string" || body.length > 2000000) return null;
    try { return JSON.parse(body); } catch (_) { return null; }
  }
  function object(x) { return x !== null && typeof x === "object" && !Array.isArray(x); }
  function safe(x, max) {
    return typeof x === "string" && x.length > 0 && x.length <= max && /^[\x20-\x7E]+$/.test(x)
      && x.trim() === x;
  }
  function identifier(x) {
    if (typeof x === "number" && Number.isSafeInteger(x) && x >= 0) x = String(x);
    return safe(x, 256) ? x : "";
  }
  function valid(a) {
    return object(a) && safe(a.token, 8192) && identifier(a.userId) && identifier(a.openId);
  }
  function statusCode(r) { return Number(r && (r.status || r.statusCode)); }
  function successful(r) {
    return object(r) && r.success !== false &&
      (r.code === 0 || r.code === "0" ||
       ((r.code === null || r.code === undefined) && r.success === true));
  }
  function risk(r) {
    return object(r) && /人机|验证码|账户异常|账号异常|风控|风险|captcha|risk/i.test(
      [r.message, r.msg].filter(x => typeof x === "string").join(" "));
  }
  function status(r) {
    if (!object(r) || !object(r.signArea)) return null;
    const v = r.signArea.signStatus;
    if (v === true || v === 1) return true;
    if (v === false || v === 0) return false;
    if (typeof v === "string") {
      const s = v.trim().toLowerCase();
      if (["1", "true", "yes", "y", "已签到", "signed", "done"].includes(s)) return true;
      if (["0", "false", "no", "n", "未签到"].includes(s)) return false;
    }
    return null;
  }
  function balance(data) {
    const n = object(data) && object(data.infoArea) ? data.infoArea.userIntegral : null;
    if (typeof n === "number" && Number.isSafeInteger(n) && n >= 0) return n;
    if (typeof n === "string" && /^\d{1,14}$/.test(n)) return Number(n);
    return null;
  }
  function balanceText(data) {
    const n = balance(data);
    return n === null ? "停车币余额暂不可用" : "当前停车币：" + n;
  }
  function header(headers, name) {
    if (!object(headers)) return "";
    const key = Object.keys(headers).find(k => k.toLowerCase() === name);
    return key ? headers[key] : "";
  }
  function readAccount() {
    return parse($persistentStore.read(KEY));
  }
  function saveLogin() {
    if (!LOGIN.test(String($request.url || "")) ||
        typeof $response === "undefined" || statusCode($response) !== 200) return;
    const r = parse($response.body);
    if (!object(r) || risk(r) || r.success === false) return;
    const candidates = [r.obj, r.data, r.result, r].filter(object);
    let account = null;
    for (const c of candidates) {
      const a = {
        token: c.token,
        userId: identifier(c.userId || c.user_id),
        openId: identifier(c.serviceId || c.openId || c.openid)
      };
      if (valid(a)) { account = a; break; }
    }
    if (!account) return;
    const old = readAccount();
    if (valid(old) && (old.userId !== account.userId || old.openId !== account.openId)) {
      notify("检测到不同账号", "请先手动清除旧登录态，再重新登录；未覆盖。");
      return;
    }
    const ua = header($request.headers, "user-agent");
    if (safe(ua, 1024)) account.ua = ua;
    else if (valid(old) && safe(old.ua, 1024)) account.ua = old.ua;
    // Only the registered mini-program referer is accepted; no arbitrary URLs.
    const ref = header($request.headers, "referer");
    if (typeof ref === "string" && /^https:\/\/servicewechat\.com\/wx24b70f0ad2a9a89a\/\d+\/page-frame\.html$/.test(ref))
      account.referer = ref;
    else if (valid(old) && typeof old.referer === "string") account.referer = old.referer;
    if ($persistentStore.write(JSON.stringify(account), KEY) !== true) {
      notify("登录态保存失败", "请检查插件本地存储权限。"); return;
    }
    if (!valid(old) || old.token !== account.token)
      notify("登录态已保存", "可手动运行一次签到；不会显示或上传到其他站点。");
  }

  function request(path, a, body) {
    if (path !== "show/query" && path !== "task/receive") throw new Error("route");
    const headers = {
      "Content-Type": "application/json;charset=UTF-8",
      "Accept": "application/json",
      "Accept-Language": "zh-CN,zh;q=0.9",
      applicationVersion: "1.5.3",
      token: a.token,
      uc_id: a.openId
    };
    if (safe(a.ua, 1024)) headers["User-Agent"] = a.ua;
    if (typeof a.referer === "string" && /^https:\/\/servicewechat\.com\/wx24b70f0ad2a9a89a\/\d+\/page-frame\.html$/.test(a.referer))
      headers.Referer = a.referer;
    else headers.Referer = "https://servicewechat.com/wx24b70f0ad2a9a89a/347/page-frame.html";
    return new Promise(resolve => {
      $httpClient.post({
        url: BASE + path, headers, body: JSON.stringify(body), timeout: 12000,
        "auto-redirect": false, "auto-cookie": false, insecure: false
      }, (error, response, data) => {
        if (error) return resolve({kind: "network"});
        const code = statusCode(response);
        if (code === 401 || code === 403) return resolve({kind: "auth"});
        if (code < 200 || code >= 300 || !Number.isFinite(code)) return resolve({kind: "http"});
        const r = parse(data);
        if (!object(r)) return resolve({kind: "invalid"});
        if (risk(r)) return resolve({kind: "risk"});
        if (r.code === "SYT0999") return resolve({kind: "auth"});
        if (!successful(r)) return resolve({kind: "rejected"});
        resolve({kind: "ok", data: r.data});
      });
    });
  }

  function query(a) {
    return request("show/query", a, {
      userId: a.userId, openId: a.openId, h5Source: SOURCE, reqVersion: "V2.0"
    });
  }
  function fail(kind, afterSubmit) {
    if (kind === "risk") return notify("平台要求人工处理", "已停止，不尝试绕过或重试。");
    if (kind === "auth") return notify("登录态失效或访问被拒绝", "请打开小程序重新登录或手动确认。");
    if (afterSubmit) return notify("本次签到结果未确认", "为了避免重复提交，今天不再自动提交，请打开小程序核实。");
    notify("积分查询失败", "没有提交签到，请检查网络或在小程序中确认。");
  }

  async function sign() {
    const a = readAccount();
    if (!valid(a)) return notify("未获取登录态", "请打开微信捷停车小程序完成登录。");
    const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    const first = await query(a);
    if (first.kind !== "ok") return fail(first.kind, false);
    const signed = status(first.data);
    if (signed === true) return notify("今日已签到", balanceText(first.data));
    if (signed !== false) return notify("签到状态无法识别", "没有提交签到，请在小程序内确认。");
    // Read again immediately before submitting to protect against login refresh
    // and repeated manual/cron invocations sharing this store.
    const current = readAccount();
    if (!valid(current) || current.token !== a.token ||
        current.userId !== a.userId || current.openId !== a.openId)
      return notify("登录态已变化", "本次未提交，请重新运行。");
    if ($persistentStore.read(DAY) === day)
      return notify("今天已提交过签到", "本次仅查询，不重复提交；请在小程序中确认。");
    if ($persistentStore.write(day, DAY) !== true || $persistentStore.read(DAY) !== day)
      return notify("无法记录签到尝试", "为防重复提交，本次停止。");
    const receive = await request("task/receive", a, {
      userId: a.userId, openId: a.openId, taskNo: "T00", reqSource: SOURCE,
      platformType: SOURCE, osType: "IOS", token: a.token
    });
    if (receive.kind !== "ok") return fail(receive.kind, true);
    const confirm = await query(a);
    if (confirm.kind !== "ok") return fail(confirm.kind, true);
    if (status(confirm.data) !== true)
      return notify("签到结果待核实", "服务端已接受请求但未显示已签到；今日不再提交。");
    notify("签到成功", balanceText(confirm.data));
  }

  try {
    if (capture) saveLogin();
    else if ($argument === "clear") {
      // Keep the daily attempted marker even when clearing the login.
      if ($persistentStore.write(undefined, KEY) === true && !$persistentStore.read(KEY))
        notify("登录态已清除", "未删除其他插件数据。");
      else notify("清除失败", "请检查本地存储权限。");
    } else if ($argument === "daily") await sign();
    else notify("未知运行方式", "本次未提交。");
  } catch (_) {
    notify("执行异常", "未输出原始响应或凭证，请检查小程序。");
  } finally {
    if (capture) $done({}); else $done();
  }
})();
