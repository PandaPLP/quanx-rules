const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const config = fs.readFileSync(path.join(__dirname, '../loon/JTC-SignIn.plugin'), 'utf8');
const scriptLines = config.split('[Script]\n')[1].split('\n[MITM]')[0].trim().split('\n');
test('the three original triggers continue to use the unchanged local script', () => {
  assert.equal(scriptLines.length, 4);
  for (const line of scriptLines.slice(0, 3)) assert.match(line, /then script\("jtc\.js"\) with/);
  assert.equal(scriptLines.filter(line => line.includes('raw.githubusercontent.com')).length, 1);
});
test('clear script is a separate manual action, not cron or HTTP', () => {
  assert.equal(scriptLines[3], 'generic then script("https://raw.githubusercontent.com/PandaPLP/quanx-rules/main/loon/JTC-ClearLogin.js") with tag="捷停车清除全部登录态", timeout=10');
});
test('capture retains the original script header URL scope and requires response body', () => {
  const capture = scriptLines[0];
  assert.ok(capture.startsWith('response if ${url} ~= '));
  const pattern = capture.slice(capture.indexOf('~= /') + 4, capture.indexOf(' then script')).slice(0, -1);
  const rx = new RegExp(pattern);
  assert.ok(rx.test('https://www.jslife.com.cn/wxhttp/weixin/xcx/get_openid_by_code?test=1'));
  assert.ok(rx.test('http://www.jslife.com.cn/wxhttp/another/endpoint'));
  assert.ok(!rx.test('https://www.jslife.com.cn.example.org/wxhttp/test'));
  assert.ok(!rx.test('https://www.jslife.com.cn/other/test'));
  assert.match(capture, /requires_body=true, timeout=20/);
});
test('manual and daily tasks share the original entrypoint and timeout', () => {
  assert.match(config, /schedule = input,"0 8 \* \* \*",type=string/);
  assert.match(config, /daily = switch,false,type=boolean/);
  assert.ok(scriptLines[1].startsWith('cron ${schedule} '));
  assert.ok(scriptLines[1].includes('enable=${daily}'));
  assert.ok(scriptLines[2].startsWith('generic '));
  assert.ok(scriptLines.slice(1, 3).every(line => /timeout=300$/.test(line)));
});
test('MITM scope is limited to the original host', () => {
  assert.equal(config.split('[MITM]\n')[1].trim(), 'hostname = www.jslife.com.cn');
});


const vm = require('node:vm');
const clearScript = fs.readFileSync(path.join(__dirname, '../loon/JTC-ClearLogin.js'), 'utf8');

function runClear(options = {}) {
  const key = 'jtc_data';
  const fakeAccounts = '[{"token":"fake-token-one"},{"token":"fake-token-two"},{"token":"fake-token-three"}]';
  const store = new Map([['unrelated-plugin', 'preserve-me']]);
  if (!options.empty) store.set(key, options.initial ?? fakeAccounts);
  const accesses = [];
  const messages = [];
  let done = 0;
  let network = 0;
  const api = {
    read(k) {
      accesses.push(['read', k]);
      if (options.readFailure) throw new Error('fake-token-one');
      return store.get(k);
    },
    write(value, k) {
      accesses.push(['write', k, value]);
      if (options.writeThrows) throw new Error('fake-token-two');
      if (options.writeFailure) return false;
      if (!options.lieAboutDeletion) {
        if (value === undefined) store.delete(k);
        else store.set(k, value);
      }
      return true;
    },
    remove() { throw new Error('must not remove all keys'); },
  };
  const ctx = {
    console: {log: (...xs) => messages.push(xs.join(' '))},
    $notification: {post: (...xs) => {
      if (options.notificationFailure) throw new Error('notifications unavailable');
      messages.push(xs.join(' '));
    }},
    $done: () => { done++; },
    $httpClient: new Proxy({}, {get() { network++; throw new Error('network forbidden'); }}),
  };
  if (!options.noStorage) ctx.$persistentStore = api;
  if (options.httpTrigger) ctx.$request = {url: 'https://example.invalid/'};
  vm.runInNewContext(clearScript, ctx, {timeout: 500});
  assert.equal(done, 1);
  assert.equal(network, 0);
  assert.equal(store.get('unrelated-plugin'), 'preserve-me');
  assert.ok(accesses.every(call => call[1] === key));
  assert.doesNotMatch(messages.join(' '), /fake-token|preserve-me/);
  return {store, accesses, messages: messages.join(' ')};
}

test('clears three saved accounts with one targeted delete and readback', () => {
  const r = runClear();
  assert.equal(r.store.has('jtc_data'), false);
  assert.deepEqual(r.accesses, [['read', 'jtc_data'], ['write', 'jtc_data', undefined], ['read', 'jtc_data']]);
  assert.match(r.messages, /全部捷停车登录态已清除/);
});
test('no saved state is an idempotent no-op', () => {
  const r = runClear({empty: true});
  assert.deepEqual(r.accesses, [['read', 'jtc_data']]);
  assert.match(r.messages, /没有已保存的登录态/);
});
test('corrupt stored content can be cleared without parsing or logging it', () => {
  const r = runClear({initial: 'fake-token-one: malformed'});
  assert.equal(r.store.has('jtc_data'), false);
  assert.match(r.messages, /全部捷停车登录态已清除/);
});
test('write failure preserves state and reports failure', () => {
  const r = runClear({writeFailure: true});
  assert.equal(r.store.has('jtc_data'), true);
  assert.match(r.messages, /清除未完成/);
  assert.doesNotMatch(r.messages, /全部捷停车登录态已清除/);
});
test('write exceptions are handled without leaking stored data', () => {
  const r = runClear({writeThrows: true});
  assert.equal(r.store.has('jtc_data'), true);
  assert.match(r.messages, /清除未完成/);
});
test('successful API return without readback deletion is not a success', () => {
  const r = runClear({lieAboutDeletion: true});
  assert.equal(r.store.has('jtc_data'), true);
  assert.match(r.messages, /清除未完成/);
});
test('read failures do not attempt deletion', () => {
  const r = runClear({readFailure: true});
  assert.deepEqual(r.accesses, [['read', 'jtc_data']]);
  assert.match(r.messages, /清除未完成/);
});
test('missing storage API reports failure without touching other state', () => {
  const r = runClear({noStorage: true});
  assert.deepEqual(r.accesses, []);
  assert.match(r.messages, /清除未完成/);
});
test('HTTP invocation is refused without touching storage', () => {
  const r = runClear({httpTrigger: true});
  assert.deepEqual(r.accesses, []);
  assert.equal(r.store.has('jtc_data'), true);
  assert.match(r.messages, /清除未完成/);
});
test('notification failure still completes and logs result', () => {
  const r = runClear({notificationFailure: true});
  assert.equal(r.store.has('jtc_data'), false);
  assert.match(r.messages, /全部捷停车登录态已清除/);
});
