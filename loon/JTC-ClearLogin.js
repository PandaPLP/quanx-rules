// Loon manual action: clear only the original JTC script's login state.
// No network requests, no changes to the original jtc.js, no credential logging.
(function () {
  "use strict";
  var key = "jtc_data";
  var subtitle = "清除未完成";
  var message = "请确认插件有本地存储权限，关闭定时任务与登录态捕获后重试。";
  function isAbsent(value) {
    return value === undefined || value === null || value === "";
  }

  try {
    // A separate explicit manual action; never run from an HTTP trigger.
    if (typeof $request !== "undefined") {
      throw new Error("HTTP trigger refused");
    }
    if (typeof $persistentStore === "undefined") {
      throw new Error("Storage unavailable");
    }
    var before = $persistentStore.read(key);
    if (isAbsent(before)) {
      subtitle = "没有已保存的登录态";
      message = "如需重新获取，开启登录态捕获并打开捷停车小程序。";
    } else {
      // Loon documents write(undefined, key) as deleting only the named key.
      if ($persistentStore.write(undefined, key) !== true) {
        throw new Error("Delete failed");
      }
      if (!isAbsent($persistentStore.read(key))) {
        throw new Error("Delete not verified");
      }
      subtitle = "全部捷停车登录态已清除";
      message = "请开启登录态捕获，重新打开捷停车小程序获取账号。";
    }
  } catch (_) {
    // Do not emit exceptions or stored values; they may contain credentials.
  } finally {
    console.log("[捷停车] " + subtitle);
    try {
      $notification.post("捷停车", subtitle, message);
    } catch (_) {
      // Result remains in the execution log if notifications are unavailable.
    } finally {
      $done();
    }
  }
})();
