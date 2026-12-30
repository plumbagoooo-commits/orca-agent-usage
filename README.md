# Agent Usage

一个 Orca 插件，把 Claude Code、Codex、OpenCode 和 DeepSeek Harness 四个代理的额度、用量、花费和工作状态集中显示在状态栏和侧边栏面板里。

[![Orca 插件市场](https://img.shields.io/badge/Orca-插件市场-6366F1?style=for-the-badge)](https://orca.dev/plugins/plumbagoooo-commits/orca-agent-usage)
[![下载最新版本](https://img.shields.io/github/v/release/plumbagoooo-commits/orca-agent-usage?style=for-the-badge&label=下载最新版&color=16835B)](https://github.com/plumbagoooo-commits/orca-agent-usage/releases/latest)

## 快速安装

支持 Orca 1.4.248 及以上版本，双击定位终端需要 1.4.259 或以上版本。

**在 Orca 中安装**　打开 **设置 → 插件 → 添加插件 → 从 Git URL 安装**，粘贴以下仓库地址，点击安装。

```text
https://github.com/plumbagoooo-commits/orca-agent-usage
```

**在终端中安装**　复制并运行以下命令。

```sh
orca plugin install plumbagoooo-commits/orca-agent-usage
```

插件以 trusted-worker 方式在本机运行。安装时请核对来源及权限，按 Orca 提示确认。

<p align="center"><img src="docs/screenshot.png" width="460" alt="Agent Usage 面板展示今日用量、四位像素角色、订阅额度、按量费用和近 7 天趋势"></p>

## 功能

- **状态栏**：Claude 和 Codex 的 5 小时额度占比，以及今天的按量花费。点击可以打开或收起右侧边栏。额度到 80% 变黄，到 95% 变红，提醒阈值可以在设置里改。
- **今日概览**：显示含缓存的 Token 总量、按量费用和运行中的任务数。点击 USD / CNY 切换面板币种，按设置中的汇率换算。
- **办公大厅**：一个像素风小场景，每个代理是一个角色。
  - 干活的代理坐到自己的工位敲电脑；等你回复的代理在工位上歪头询问。
  - 空闲的代理会去喝咖啡、跑步机健身、跳绳、戴耳机听歌或在沙发上打盹。
  - 可切换紧凑模式或收起办公室。悬停查看用量，单击展开明细，角色会挥手并送出爱心，双击定位关联终端。存在多个终端时，点击对应任务跳转。
  - 按住角色拖动，小人会在空中晃动挣扎。松手后小人落回地板，工作中的角色会走回工位。拖动不会中断任务。
  - 把空闲角色拖到亮起的区域，松手就能喝咖啡、上跑步机、跳绳、听歌或在沙发打盹。已占用的位置不会亮起。
  - 单击空闲角色，再点办公室中间的空地让她走过去。遇到同伴时会打招呼。连续点击角色会开心跳起。
  - 四个专属工位随角色入座亮屏，蓝色问号表示等待回复。光线随本地时间变化，窗外的雨是装饰动画。
  - 达到额度提醒阈值时显示感叹号，任务完成回到空闲时显示对勾和庆祝动画。
  - 窗外天色跟着真实时间变化，挂钟显示当前时间。
- **订阅额度**：Claude 和 Codex 的 5 小时、每周额度进度条，以及距离重置还有多久。登录凭证过期时显示上次读到的额度和读取时间。
- **今日按量花费**：OpenCode（实际计费）和 DeepSeek（按官方人民币价格、区分高峰和空闲时段估算）。
- **用量趋势**：可选今日、近 7 天、近 30 天或本月，查看 Token 或按量花费。点击图例筛选代理，悬停柱形查看当日数据。
- **正在运行**：当前在工作的代理和任务。

## 数据来源

插件只读取本机文件，不修改它们，也不联网。

| 代理 | 读取位置 |
|---|---|
| Claude Code | `~/.claude/projects/**/*.jsonl` |
| Codex | `~/.codex/sessions/**/*.jsonl` |
| OpenCode | `~/.local/share/opencode/opencode.db` |
| DeepSeek Harness | `~/.dsh/sessions/**/session.v4.jsonl.zstd` |
| 额度 | `orca account list --json` |

## 许可证与角色素材

Agent Usage 的原创插件代码采用 [MIT 许可证](LICENSE)。该许可不涵盖第三方角色设计、宠物图集及截图中的第三方美术素材。

四套默认角色随插件安装，保存在 `pets/<id>/`，无需安装 Codex 或另行下载。

各套素材适用原作者的授权条件。GPT 宠物包附有[单独的 MIT 许可证](pets/gpt-pet/LICENSE)。使用或再分发其他素材前，请查阅下方来源并向相关权利人确认授权。

| 代理 | 宠物 id | 来源 |
|---|---|---|
| Claude | `chengli-tsundere` | [klu6163-droid/Claude-Codex-pet](https://github.com/klu6163-droid/Claude-Codex-pet) |
| Codex | `gpt-pet` | [weit0529/gpt-pet](https://github.com/weit0529/gpt-pet) |
| OpenCode | `opencode-chibi` | 根据用户提供的像素图制作，[角色参考](https://www.bilibili.com/opus/1233069202138464289) |
| DeepSeek | `deepseek-whale-girl` | [richray666/deepseek-whale-girl-codex-pet](https://github.com/richray666/deepseek-whale-girl-codex-pet) |

想换角色，就把别的 Codex 宠物包放进 `~/.codex/pets`，然后在 **设置 → 插件 → Agent Usage** 里填它的文件夹名。留空或自定义包读取失败时，恢复该代理的内置角色。

## 设置

| 设置项 | 说明 |
|---|---|
| `pet_claude` / `pet_codex` / `pet_opencode` / `pet_dsh` | 各代理使用的宠物包 id |
| `cnyPerUsd` | 人民币兑美元汇率，用来换算 DeepSeek 的花费，默认 7.1 |
| `quotaWarnPercent` | 状态栏变黄的额度百分比，默认 80 |

## 本地开发

```sh
orca plugin install <本仓库目录>   # 安装；需要确认时按提示加 --approve <fingerprint>
orca plugin test .                 # 运行测试
orca plugin check .                # 校验
orca plugin dev watch .            # 开发模式：改代码后自动重载
```

源码结构：

- `src/worker.ts`：定时收集用量、更新状态栏、响应面板请求、读取角色图集
- `src/collect.ts`：读取各代理的本地记录和价格计算
- `src/panel.ts`：面板界面和办公大厅
- `src/protocol.ts`：面板和 worker 之间的数据类型
