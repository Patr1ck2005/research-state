# 研究状态框架 · Research State

[中文](#中文) · [English](#english)

![科研全景：领域地形](docs/images/terrain-light.png)

**[在线演示 · Live demo](https://patr1ck2005.github.io/research-state/demo/)** — 示例课题全部虚构 · all topics and people are fictional.

---

## 中文

一个研究者手上常有几十个课题、想法和合作。它们各自走到了哪一步？哪些在等我？这些判断是谁做的，凭什么？

这个仓库是一套**给 Agent 读的规范**：Agent 读懂它，就能在任意数据源（Markdown 笔记、Git 仓库、数据库）上搭建和维护研究级课题的状态，并画成一张给人看的总览。

### 这也是一次发布方式的探索

作者在探索 AI 时代一种新的发布方式。传统的软件发布交出一个人人通用的成品，用户去适应它。这里发布的是**想法本身**：一套成体系的规范，相当于系统化整理过的提示词。它写清要解决什么问题、核心概念是什么、数据和操作的边界在哪里、做成什么样算合格。

每个人的课题、笔记和习惯都不一样。读者不必照搬这里的代码，而是把 [`spec/`](spec/) 交给自己的 Agent，在自己的数据上长出一个**高度自定义**的版本：界面可以不同，数据源可以不同，只要守住同一套认知状态和验收规则。

仓库里的在线演示和示例课题库，是作者按这套规范为自己搭出的一个实例，用来说明规范落地后大概是什么样子，而不是唯一正确的实现。这种“发布规范与想法、由各自的 Agent 实现”的方式本身还在试验中，欢迎在 issue 里讨论它好用在哪里、不好用在哪里。

**怎么用：** 把 `spec/` 目录和你的课题资料一起交给 Agent，先让它读[规范总览](spec/README.md)和[认知状态](spec/01-认知状态.md)，再按[验收规则](spec/05-验收规则.md)检查它做出来的东西。

### 核心概念：认知状态

每一条课题状态都写明**谁说的、凭什么、是否经作者确认**。

| 状态 | 含义 |
|---|---|
| 作者原意 | 作者本人的原话 |
| 作者确认 | Agent 提出、作者认可 |
| 实测或原始数据 | 提交记录、文件时间、已发表论文 |
| Agent 推断或建议 | Agent 读出或推出，尚未确认 |
| 待核 | 读不出可靠值，不猜 |

只有作者能把推断升级为确认。Agent 的推断在界面上永远显示为“建议”，不会冒充事实。

点开任何一个课题，每条属性都带着它的认知状态和出处：文件、行号、摘句、采集时间。下图中，“进度”有 Agent 看过但读不出可靠值，标为待核。“取向”是 Agent 的建议，等作者确认。

![详情面板里的属性来源](docs/images/detail-facts.png)

### 一份数据，五个视图

| 领域地形 | 合作网络 |
|---|---|
| ![领域地形](docs/images/lens-terrain.png) | ![合作网络](docs/images/lens-network.png) |
| **进度河流** | **时间轴** |
| ![进度河流](docs/images/lens-river.png) | ![时间轴](docs/images/lens-time.png) |
| **语义地图** | **深色模式** |
| ![语义地图](docs/images/lens-semantic.png) | ![深色模式](docs/images/terrain-dark.png) |

视图之间平滑切换，同一个课题始终能被跟住：

![切换视图](docs/images/switch-lenses.webp)

远看只见大类和要点，拉近才出现课题名、代表图和卡片：

![渐进披露](docs/images/zoom-in.webp)

| 近景卡片：代表图、状态与阶段 | 图层面板兼作图例 |
|---|---|
| ![近景卡片](docs/images/near-cards.png) | ![图层与图例](docs/images/layers-panel.png) |

示例课题库里的代表图全部由脚本合成，每张都标有 *Synthetic*：

![示例代表图](docs/images/example-figures.png)

### 仓库里有什么

| 目录 | 内容 |
|---|---|
| [`spec/`](spec/) | 规范正文（中文）：认知状态、数据契约、操作契约、设计标准、验收规则 |
| [`examples/lab/`](examples/lab/) | 虚构的海岸与极地地球科学实验室，按规范组织的示例课题库 |
| [`demo/`](demo/) | 在线演示：参考实现“科研全景”的前端，读取示例课题库 |
| [`tools/`](tools/) | 示例库到全景数据的转换器、出图脚本、隐私扫描 |

### 本地运行

```bash
pip install -r requirements.txt
python tools/make_figures.py      # 生成示例代表图
python tools/build_demo.py        # 示例库 → demo/data/panorama.json
python -m http.server 8000
```

然后打开 <http://localhost:8000/demo/>。

### 状态

规范是草稿，正在由作者逐条审定。参考实现来自作者自用的科研工作台，后端不在本仓库中。

### 许可

规范、示例和图片：[CC BY 4.0](LICENSE-docs)。代码：[Apache-2.0](LICENSE)。第三方库保留各自的许可证。

---

## English

A researcher often carries dozens of topics, ideas and collaborations at once. Where does each one stand? Which ones are waiting on me? And who made each of those calls, on what evidence?

This repository is a **specification written for agents**. An agent that reads it can build and maintain the state of research-grade topics on any data source (Markdown notes, Git repositories, databases) and draw it as an overview for the human.

### An experiment in publishing

The author is exploring a new way to publish in the age of AI. A conventional software release ships one finished product that everyone adapts to. This repository publishes **the idea itself**: a systematic specification, in effect a carefully organised set of prompts. It states the problem, the core concepts, the boundaries of data and operations, and what counts as done.

Every researcher's topics, notes and habits differ. Rather than copying the code here, hand [`spec/`](spec/) to your own agent and let it grow a **highly customised** version on your own data. The interface and the data sources may differ, as long as the same epistemic states and acceptance rules hold.

The live demo and the example library are one instance the author built from this spec. They show roughly what the spec looks like in practice and are not the only correct implementation. Publishing specs and ideas for each reader's agent to implement is itself still an experiment. Discussion of where it works and where it falls short is welcome in the issues.

**How to use it:** give the `spec/` folder and your own research material to an agent. Have it read the [overview](spec/README.md) and [epistemic status](spec/01-认知状态.md) first, then check what it builds against the [acceptance rules](spec/05-验收规则.md).

### Core idea: epistemic status

Every statement about a topic records **who said it, on what basis, and whether the author confirmed it**: *author said*, *author confirmed*, *measured or raw data*, *agent-inferred*, or *unverified*. Only the author can promote an inference to a confirmed value. Agent inferences always appear as suggestions, never as facts. When nothing reliable can be read, the value is *unverified*, not a guess.

### What is here

- **`spec/`**: the specification (in Chinese) in four layers: data contract, operation contract, design standard and acceptance rules, built around epistemic status.
- **`examples/lab/`**: a fictional coastal and polar geoscience lab organised by the spec.
- **`demo/`**: the front end of the reference implementation, the *Research Atlas*, reading the example library. Five lenses: field terrain, collaboration network, progress river, timeline and semantic map.
- **`tools/`**: the converter from the example library to the atlas data, figure generation, and a privacy scan.

![Lens switching](docs/images/switch-lenses.webp)

The spec is a draft under review by its author. The reference implementation comes from the author's own research cockpit. Its back end is not part of this repository.

### License

Spec, examples and images: [CC BY 4.0](LICENSE-docs). Code: [Apache-2.0](LICENSE). Third-party libraries keep their own licenses.
