# 网络分流规则与 Loon 插件

这个仓库保存 Quantumult X 和 Loon 使用的网络规则。仓库是公开的，请勿提交订阅地址、节点密码、证书或私钥。

## 文件说明

| 文件 | 用途 |
| --- | --- |
| [quanx/AppleFlow.list](quanx/AppleFlow.list) | **Quantumult X 推荐版**：5 条直连、38 条交给独立的 `AppleAI` 策略组；可为 AI 服务选择与 Loon 相同的节点。 |
| [apple-services.list](apple-services.list) | Quantumult X 原订阅地址的兼容版：同样的 43 条规则；将 `AppleAI` 替换为内置 `proxy`，无需另建策略组。 |
| [loon/AppleFlow-PROXY-fixed.plugin](loon/AppleFlow-PROXY-fixed.plugin) | Loon 的 AppleFlow 兼容修正版（1.0.1）。[中文说明](loon/README.md)。 |

两份 Quantumult X 规则**二选一**，不要同时导入。以 Loon 插件的 `[Rule]` 为分流事实源，三份文件的域名及精确/后缀匹配方式须保持一致；只适配客户端语法和代理策略名。基于 [AppleFlow](https://github.com/Kianuni/AppleFlow)，原作者 Kianuni，MIT 许可保留于规则文件。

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

## Loon 使用与维护

导入 Loon 插件时，将插件的 PROXY 绑定到需要的策略组。在 Loon 请求记录中核对实际策略。现有文件路径可能已被客户端订阅使用；移动或重命名前请先检查并更新引用。修改后同步核对两种客户端规则，必要时恢复原版本。
