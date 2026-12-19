# Lei Resource Parser · v1.0.0

独立实现的 Quantumult X 资源解析器（候选版，2026-12-19）。目的：尽量兼容常见节点订阅，并使返回完整 Quantumult X 配置的 YToo 能作为节点资源定期更新。不复制第三方解析器代码，不上传私人订阅，不调用第三方转换服务。

## 本地启用（先保留正式配置）

Quantumult X 每份配置只有一个全局 `resource_parser_url`，会影响所有启用资源解析器的节点、分流与重写资源。**不要直接覆盖正式配置。** 先复制本地配置（保留现有节点与证书），用副本进行验证。

1. 在副本的 `[general]` 中仅替换原来一行：

   ```ini
   resource_parser_url = https://raw.githubusercontent.com/PandaPLP/quanx-rules/main/quanx/parsers/lei-resource-parser-v1.js
   ```

   在客户端更新资源解析器。保留旧地址以供回退；正式 Lei-Lite.conf 仍沿用原地址。

2. 在节点资源中新增 YToo **原先能够返回完整 QuanX 配置的链接**，不要导入为整份配置。打开资源解析器。使用自己保存的真实链接（请勿提交仓库）。可选在链接末尾添加 `#lei-ytoo=1`（若已有片段则并入其参数），要求其响应一定含 `[server_local]`。该标记不是服务器请求参数，未添加时也能自动识别完整配置。

   示意（占位符不能直接使用）：

   ```ini
   [server_remote]
   <你的YToo完整配置链接>#lei-ytoo=1, tag=YToo, update-interval=172800, opt-parser=true, enabled=true
   ```

   48 小时由 Quantumult X 自己调度，不需要任何额外后台任务。客户端必须能获取有效的最新配置；本解析器不能绕过网络、授权、服务端响应或客户端协议限制。

3. 先手动更新并核对节点数、标签、实际连接及 AI 节点。保留现有手工导入的 YToo 节点与原 DNS alias，直到远程资源确实正常。测试时避免同名节点干扰（可暂时在测试副本里删除手工 YToo 节点，原配置不动）。确认远程节点正常后，仅清理不再需要的旧 YToo 静态节点及其专属 DNS alias；不要移除其他 DNS、规则或证书。同时核对其他机场及已开启的分流、重写更新。

4. 如果有任何资源不兼容，切回原配置/原解析器。特别注意知乎的 JS 型重写目前不能由本版本转换；它的已有缓存不代表能持续更新。不要把候选版当作正式全局替代版本。

## YToo 更新原理

- 每次从响应提取 `[server_local]`，不导入供应商的分流、策略、任务、证书或 DNS 整段配置。
- 过滤完整配置中以「到期/重置/获取/流量 + 冒号」开头的统计节点，保留真实节点名称与原有参数。
- 从同一响应的 `[dns]` 识别精确 `alias=/来源域名/目标域名`，解析别名链并将有明确 TLS 主机名的受支持节点的连接地址替换为最终目标；保持端口、TLS 主机名、密码、UDP 和其他参数不变。不影响系统 DNS。别名有冲突、循环、通配符、或无法保持 TLS 身份时返回错误，不默默忽略。
- 每次更新重新计算映射，不保存密码或映射缓存。若下载失败、返回 HTML/JSON 错误页、没有有效节点、存在不支持的节点或同名不同节点，返回解析错误，不返回空的成功结果。

## 兼容范围

| 输入类型 | v1 候选版 |
| --- | --- |
| QX 原生节点行 / 完整 QX 配置 / Base64 包装 | 支持识别；原生行尽量原样传递。识别 SS、VMess、VLESS、Trojan、HTTP、SOCKS5、AnyTLS、Hysteria2、Mieru。实际协议须由客户端版本支持。 |
| 常见 URI / Base64 混合 URI 列表 | SS（含基础 simple-obfs/websocket 插件）、SSR、VMess v2 JSON（基础 TCP/WS）、VLESS/Trojan（基础 TCP/WS TLS 与部分 Reality 参数）、AnyTLS、Hysteria2、带认证 HTTP(S)/SOCKS5(S)。不支持的参数明确报错。 |
| Clash/Mihomo YAML、Surge/Loon 专用完整格式、其他 JSON | 暂不支持；请优先使用供应商提供的原生 QX 链接。 |
| 分流资源 | 支持常见原生与 DOMAIN/IP 类型；缺省策略只对本仓库已知的三条来源或显式 `#lei-policy=策略名` 生效。RuleGo 的 IP no-resolve 按既有 QX 转换方式移除（QX 未提供等价的公开语法）；其他来源默认拒绝该修饰符，除非明确用 `#lei-no-resolve=drop`。 |
| 重写资源 | 仅支持原生 URL 重写列表与 hostname；不能把 JS、模块、插件自动转换为重写。 |
| VLESS Vision、gRPC 特殊传输、复杂插件/参数、定制格式 | 不转或报错，绝不静默降级传输与身份。 |

不是“所有机场都能解析”的保证；未知格式需以脱敏样例扩展测试。完整配置中的远程订阅引用不会被递归获取。

## 隐私和错误处理

解析器运行在客户端，不请求网络，不使用持久存储，不打印订阅 URL 或输入。脚本只生成节点/规则内容返回客户端；源订阅仍包含你的私人凭证。提交或反馈仅使用脱敏样例。用户显式提供的不安全 TLS 选项在适用 URI 中会保留；解析器默认不关闭校验。原生行已有参数原样保留，不属于审计过的安全配置。

## 测试与发布范围

```sh
node --test tests/lei-resource-parser.test.cjs
```

- 44 项本地自动测试通过（Node v24，模拟 Quantumult X 的 `$resource`/`$done`，每次只完成一次）。
- 合成 YToo 形状的 91 行配置测试：87 个真实节点、4 个统计项、4 组别名；两次响应验证映射自动改变。全部样例使用虚构域名与凭证。
- 另读取并转换当日公开 Unbreak（34 条）、RuleGo Proxy（513 条）、ASN China（5076 条）；不保存或重新分发上游规则。
- 未能在本环境读取 YToo 私人链接（服务端拒绝请求），未验证真实下载、客户端自动更新调度、实际握手或真机可用性。未获取其他失败机场的响应，不能保证它们全部恢复。
- 未修改正式 `Lei-Lite.conf`、Loon 配置、任何用户节点、证书、去广告资源或分流。
- 版本文件独立保存；后续兼容修改应发布为新版本，便于回退。

参考官方 [资源解析器 API](https://github.com/crossutility/Quantumult-X/blob/master/resource-parser.js) 与 [配置语法](https://github.com/crossutility/Quantumult-X/blob/master/sample.conf)。
