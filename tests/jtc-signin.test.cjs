const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const config = fs.readFileSync(path.join(__dirname, '../loon/JTC-SignIn.plugin'), 'utf8');
const scriptLines = config.split('[Script]\n')[1].split('\n[MITM]')[0].trim().split('\n');
test('only the unchanged local script is referenced by all three triggers', () => {
  assert.equal(scriptLines.length, 3);
  for (const line of scriptLines) assert.match(line, /then script\("jtc\.js"\) with/);
  assert.doesNotMatch(config, /raw\.githubusercontent\.com[^\s]*\.js\b/);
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
  assert.ok(scriptLines.slice(1).every(line => /timeout=300$/.test(line)));
});
test('MITM scope is limited to the original host', () => {
  assert.equal(config.split('[MITM]\n')[1].trim(), 'hostname = www.jslife.com.cn');
});
