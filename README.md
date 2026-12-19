# 网络分流规则与 Loon 插件

这个仓库保存 Quantumult X 和 Loon 使用的网络规则。仓库是公开的，请勿提交订阅地址、节点密码、证书或私钥。

## 文件说明

| 文件 | 用途 |
| --- | --- |
| [quanx/Lei-Lite.conf](quanx/Lei-Lite.conf) | **新：国内 / 海外双模式轻量模板**，独立日常与 AppleAI 策略组，去广告持续开启。 |
| [quanx/AppleFlow.list](quanx/AppleFlow.list) | **Quantumult X 推荐版**：5 条直连、38 条交给独立的 `AppleAI` 策略组；可为 AI 服务选择与 Loon 相同的节点。 |
| [apple-services.list](apple-services.list) | Quantumult X 原订阅地址的兼容版：同样的 43 条规则；将 `AppleAI` 替换为内置 `proxy`，无需另建策略组。 |
| [quanx/Overseas-Adblock.conf](quanx/Overseas-Adblock.conf) | Quantumult X 海外独立配置：去广告，其余流量直连。 |
| [loon/AppleFlow-PROXY-fixed.plugin](loon/AppleFlow-PROXY-fixed.plugin) | Loon 的 AppleFlow 兼容修正版（1.0.1）。[中文说明](loon/README.md)。 |

两份 Quantumult X 规则**二选一**，不要同时导入。以 Loon 插件的 `[Rule]` 为分流事实源，三份文件的域名及精确/后缀匹配方式须保持一致；只适配客户端语法和代理策略名。基于 [AppleFlow](https://github.com/Kianuni/AppleFlow)，原作者 Kianuni，MIT 许可保留于规则文件。

## Lei Resource Parser · v1.0.0（候选版）

新增独立客户端资源解析器，支持从 YToo 完整配置提取 AnyTLS 节点并在每次资源更新时应用精确 DNS alias 映射；兼容常见原生及 URI/Base64 节点。**先在本地配置副本试用**，不自动替换正式模板的全局解析器（知乎 JS 等仍有兼容边界）。[安装、兼容范围、测试和回退](quanx/parsers/README.md) · [解析器](quanx/parsers/lei-resource-parser-v1.js) · [测试](tests/lei-resource-parser.test.cjs)。44 项自动测试已通过，实际 YToo 下载和真机连接尚待验证。不得将私人订阅或节点凭证提交本仓库。

## 推荐新方案：一个配置、国内 / 海外切换（独立 AI）

[quanx/Lei-Lite.conf](quanx/Lei-Lite.conf) 是根据两轮功能筛选新建的公开轻量模板，不覆盖现有 Loon、AppleFlow 或海外独立模板。

```
https://raw.githubusercontent.com/PandaPLP/quanx-rules/main/quanx/Lei-Lite.conf
```

**首次安装**：先将国内原配置备份至本地或 iCloud，保存新模板为另一份本地配置后在 QuanX 中关联它（不要覆盖唯一的旧配置，也不要以不可编辑的远程关联代替本地副本）。在客户端本地添加新生成的私人节点订阅。若需重写的 HTTPS 解密，在设备上重新生成、自行信任新 MITM CA，并移除旧证书的信任；切勿复制旧凭证到公开仓库。域名拒绝类广告拦截不需要 MITM。

### 策略组外观（v1.4）

常用的 `网络模式` 与 `AppleAI` 置顶相邻，日常代理、AI 专用节点与香港、日本、美国三个地区组使用 [Orz-3/mini](https://github.com/Orz-3/mini) 的 Color 系列图标。v1.2 增加 `img-url` 并调整显示顺序；v1.4 删除不常用的台湾、狮城独立分组及国内代理对它们的引用，保留 PROXY 与 AI 专用节点中的完整订阅候选，其他分流和重写不变。已安装的用户可以在本地配置中仅替换 `[policy]` 段（到下一个段落 `[server_remote]` 之前），无需重新下载整份配置或重新生成证书；保存后检查两个模式的原有选择。

### 切换（保留独立 AI 分流）

保持彩色风车（规则分流模式），不要切换客户端的全局直连模式，以保留广告 REJECT。在首页控制两个静态策略组：

| 使用场景 | 网络模式 | AppleAI |
| --- | --- | --- |
| 国内 | `国内代理` | `AI专用节点` |
| 海外（无代理） | `direct` | `direct` |

首次使用时，在 `国内代理` 下手动选择日常节点或地域，在 `AI专用节点` 中独立选择 Loon 已验证的 AI 节点。AppleFlow 的 5 条 Siri 等直连及 38 条 Apple/AI 代理规则保持不变；后者命中 AppleAI，不经日常代理组。ChatGPT、Gemini、Claude 和 Apple Intelligence 可与一般境外流量使用不同出口，即使两个节点所在地区相同也可以分别选择。切换海外时两组都应选择 direct，广告拦截和重写保持启用，无需重新导入配置。未确认 QuanX 有原生联动两个独立策略组的一键切换能力，因此不牺牲 AI 独立性来强求一键。若只切换网络模式，AppleAI 会维持原来的选择。本版不使用周期性测速策略。

### Spotify 固定直连（v1.5）

两种网络模式中，Spotify 服务按 blackmatrix7 的原生 Quantumult X 规则集直连，不增加策略组。该资源位于通用广告规则之后、境外分流之前；仍允许广告规则拦截匹配请求。当前已读取上游 30 条规则，国内真实网络的登录、搜索和在线播放仍需验证。若不可用，禁用或删除 `Spotify直连` 资源即可恢复原分流。已安装用户只需在现有 `[filter_remote]` 中微信直连与境外分流之间新增这一行；不要覆盖含私人节点和证书的本地配置：

```ini
https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/QuantumultX/Spotify/Spotify.list, tag=Spotify直连, force-policy=direct, update-interval=604800, opt-parser=false, enabled=true
```

### 保留及取舍

- AdRules、Unbreak 误拦截修正、AppleFlow、微信直连、境外与国内分流均已配置。
- 原配置中的雪球、小红书、知乎、YouTube、高德地图、闲鱼、微信链接解锁和墨鱼去开屏共 8 个重写资源，按已选功能保留。去掉微博/哔哩哔哩重写、额外独立流媒体策略、会员解锁及查询任务。
- 保持使用原有公开重写资源，不新增会员解锁模块，不表示第三方脚本本身只有去广告功能。ddgksf2013.top 的四个重写链接未能通过外部读取工具确认内容（部分重定向），其余四个 GitHub 重写文件已读取到；导入后应逐个确认资源更新及实际效果。未执行或全面安全审计第三方脚本。微信链接解锁可能略过安全提示，仍应谨慎打开陌生链接。
- 国内/海外共用系统 DNS，不强制关闭 IPv6；仅丢弃 QUIC，不默认丢弃 STUN 或全部 UDP 443，实际 YouTube 重写效果需观察。恢复证书正常校验。
- 本模板没有个人节点订阅和证书。未使用用户提供的任何私人订阅地址、密码或证书。

### 验收（真机尚未完成）

1. 资源更新无报错；私人订阅加入后各地域组候选能显示。
2. `网络模式 → direct` 且 `AppleAI → direct`：检查广告请求命中 reject，普通网站及 AI 请求最终均为 direct；验证已启用重写与普通上网。
3. `网络模式 → 国内代理` 且 `AppleAI → AI专用节点`：选择不同节点，确认普通境外请求和 AI 请求分别走预期节点、国内域名与 Siri 直连、广告依旧命中 reject。只更改其中一个代理组，另一个出口不应改变。
4. 在实际国内网络验证微信、银行、Apple 服务和所选 APP。重写导致异常时单独停用对应资源，不删除配置；若新配置整体异常，切回旧本地备份。

已静态核对独立 AI 策略、8 个重写资源、7 份启用的远程分流（另 1 份备用停用）以及无凭证/定时测速。客户端对嵌套策略组的实际切换仍待以上验证；独立的海外配置继续作为无重写、无节点的备用方案。

## Quantumult X 使用

### 推荐：独立 AppleAI 策略组

先在已有配置的 `[policy]` 中创建静态策略组 `AppleAI`（如已存在则复用），将 Loon 已验证的节点作为候选并选择它；以下订阅行加入已有 `[filter_remote]`：

```ini
https://raw.githubusercontent.com/PandaPLP/quanx-rules/main/quanx/AppleFlow.list, tag=AppleFlow, enabled=true
```

### 兼容：沿用原订阅地址

如果更希望使用内置 `proxy` 策略，不创建 AppleAI，可使用：

```ini
https://raw.githubusercontent.com/PandaPLP/quanx-rules/main/apple-services.list, tag=AppleFlow, enabled=true
```

旧地址已更新为新的混合分流，而不是原先的全部代理。两种方式均不要设置 `force-policy`（强制策略），否则文件内直连与代理的区别会被覆盖。选择分流模式，并将此资源放在可能冲突的通用规则之前，检查客户端实际命中；如采用推荐版，停用旧地址的分流资源。

### 真实 IP（客户端配置，订阅不会自动修改）

Loon 的 `real-ip` 对应的 Quantumult X 配置思路是将相同域名并入已有 `[general]` 的 `dns_exclusion_list`，而不是替换整份个人配置：

```ini
dns_exclusion_list = guzzoni.apple.com, *.guzzoni.apple.com, *.siri.apple.com, dejavu.apple.com, sequoia.apple.com, *.smoot.apple.com, *.push.apple.com
```

如果已有该设置，仅追加缺少的域名，保留原有值。它用于关闭指定域名的占位 IP 映射，不是额外的直连规则。Loon 的 `skip-proxy` 未强行翻译成 Quantumult X 的 IP 路由排除项；两客户端的完整 General 行为不保证等价。

### 检查与回退

在 Quantumult X 的请求记录中核对：`guzzoni.apple.com`、`siri.apple.com` 的相关请求命中直连；Apple Intelligence 及 ChatGPT/Gemini/Claude 的列出域名命中 AppleAI 或 proxy。验证实际 Siri 与 AI 功能，检查规则优先级及节点区域。仅进行了文件级逐条映射核对，未代替客户端实测。此规则不含节点、脚本、重写或 MITM，不修改其他配置。

原版 `apple-services.list` 可在 GitHub 历史中恢复；不要叠加旧版全代理规则。新版严格采用 Loon 的已验证规则范围，不额外保留未被该规则覆盖的旧域名。

[Quantumult X 官方配置示例](https://github.com/crossutility/Quantumult-X/blob/master/sample.conf)

## 出国：纯去广告配置

[quanx/Overseas-Adblock.conf](quanx/Overseas-Adblock.conf) 是独立的海外配置，不包含代理节点；使用 Cats-Team [AdRules](https://github.com/Cats-Team/AdRules) 原生 Quantumult X 广告域名规则，广告域名交给 reject，其他请求由 `final, direct` 直连。

下载地址：

```
https://raw.githubusercontent.com/PandaPLP/quanx-rules/main/quanx/Overseas-Adblock.conf
```

- **切换前**：先将正在使用的国内配置备份到设备或 iCloud（可能包含个人节点信息，不上传公开仓库）。把海外配置作为另一份本地文件保存。
- 在 QuanX 的配置文件区域使用关联配置功能，分别关联国内备份和海外配置。切换时选用对应本地文件；直接下载/导入配置可能覆盖当前配置，不应直接覆盖唯一的国内配置。当前未验证客户端支持真正单击切换。
- 海外配置使用规则分流模式（彩色风车），这样 REJECT 规则和直连兜底可同时生效。
- 当前海外模板不自动继承现有重写。可将你已验证的去广告重写资源加入海外本地副本；如果它们依赖 MITM，沿用设备已有的可信设置，不向仓库提交证书或私钥。无需为了这份域名拦截配置安装新证书。
- 使用任意第三方广告列表都可能误拦截；若网站异常，先禁用 AdRules 资源排查。此配置仅通过静态核查，未完成真机测试。

## Loon 使用与维护

导入 Loon 插件时，将插件的 PROXY 绑定到需要的策略组。在 Loon 请求记录中核对实际策略。现有文件路径可能已被客户端订阅使用；移动或重命名前请先检查并更新引用。修改后同步核对两种客户端规则，必要时恢复原版本。
