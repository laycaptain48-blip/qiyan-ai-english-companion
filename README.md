# 启言 · AI英语学伴（Qiyan）

面向中国 K12 的**多智能体英语口语陪练**原型 —— 中国国际大学生创新大赛参赛项目（高教主赛道·创意组）的核心闭环 Demo。

**线上 Demo（公网可直接访问）**：[https://qiyan-ai-english-companion.vercel.app](https://qiyan-ai-english-companion.vercel.app)

## 界面预览

**渐撤式支架核心机制**：同一句口语输入在不同学习者阶段的支架强度向量与反馈策略差异（左：认知阶段，高支架；右：自动化阶段，支架渐撤）。

![渐撤式支架对比](screenshots/02-fading-compare.jpg)

**学生端口语陪练**：中央调度 S 向量、六智能体实时状态与本轮 CAF 诊断。

![学生端核心引擎](screenshots/01-core-engine.jpg)

**教师端看板**：「本次真实训练汇总」（真实数据）与「班级样例基线」（样例数据）分区呈现。

![教师端看板](screenshots/03-teacher.jpg)

## 它解决什么 / 差异化内核

一节英语课内无法让每位学生开口、教师无法逐一诊断口语错误。本项目的差异化不在"又一个对话机器人"，而在**渐撤式支架（fading scaffolding）**：

中央调度依据**学习者阶段**（认知 / 联结 / 自动化）输出支架强度向量
`S = (s_input, s_prompt, s_feedback, s_correction, s_task)`，
动态调节六个智能体的介入强度。同一句学生输入，在不同阶段会得到不同强度的输入支架、反馈方式与纠错策略 —— 支架随能力提升而"渐撤"。

理论锚点：Anderson ACT-R（三阶段技能习得）、Krashen i+1（可理解输入）、Swain 输出假说与 CAF（复杂度/准确度/流利度）、Long 互动假说（澄清/确认/重铸）。

## 功能

- **学生端**：语音（Web Speech API）或文字口语训练 → 实时 CAF 诊断与错误定位 → 阶段化反馈；可视化中央调度的 S 向量与六智能体实时状态。
- **教师端**：班级诊断看板；并自动聚合本次实际练习会话（真实 CAF / 错误类型 / 阶段分布），与"班级样例基线"分区呈现。
- **课标主题**：内置义务教育英语课程标准（2022）三大主题范畴（人与自我 / 社会 / 自然）共 9 个语境，可切换、可扩展。

## 技术栈

React + Vite（前端）· Web Speech API（语音，零部署）· demo 模式本地启发式诊断 · 可切换国产备案大模型 API（智谱 / DeepSeek / 通义千问，OpenAI 兼容接口）。

## 本地运行

```bash
npm install
npm run dev
```

默认 `demo` 模式不需要密钥，适合答辩现场先保证完整闭环可跑：输入一句英文 → 切换学习者阶段 → 点击“以当前阶段重诊上一句” → 观察支架强度、反馈方式、CAF 与教师端汇总变化。

## 模型接入与密钥安全

默认配置见 `.env.example`：

```bash
cp .env.example .env.local
```

可选配置：

- `VITE_AI_PROVIDER=demo`：默认本地演示模式，不调用外部模型。
- `VITE_AI_PROVIDER=zhipu`：智谱 GLM，默认模型 `glm-4.7-flash`。
- `VITE_AI_PROVIDER=deepseek`：DeepSeek，默认模型 `deepseek-chat`。
- `VITE_AI_PROVIDER=qwen`：通义千问兼容模式，默认模型 `qwen-plus`。
- `VITE_AI_API_KEY=...`：本地调试密钥，切勿提交。
- `VITE_AI_MODEL=...`：如需覆盖默认模型名再填写。

**密钥安全（重要）**：
- 切勿把密钥提交进仓库，也切勿写进会部署到公网的前端代码（前端 JS 对任何访问者可见）。`.env` / `.env.local` 已在 `.gitignore` 中忽略。
- 生产部署：把模型调用挪到一个最小后端 / serverless 代理，密钥存服务器环境变量，前端只调自己的代理。
- 本地笔记本演示：优先使用 `demo` 模式保证闭环稳定；需要接真模型时只在 `.env.local` 写密钥。

## 目录

```
.
├── index.html
├── package.json
├── screenshots/
│   ├── 01-core-engine.jpg
│   ├── 02-fading-compare.jpg
│   └── 03-teacher.jpg
├── src/
│   ├── App.jsx     # Demo 主组件（全部逻辑）
│   └── main.jsx
├── .env.example
├── .gitignore      # 已忽略 node_modules / 构建产物 / .env 密钥
└── README.md
```

## 建议提交节奏

保持真实 commit 历史，不回填、不伪造时间。建议后续按小步提交：

1. 补充课标主题与任务语料。
2. 接入后端 / serverless 模型代理。
3. 优化学生端交互与教师端看板。
4. 加入演示视频链接与部署 URL。

## 诚信声明

教师端"班级样例基线"为演示样例数据，用于呈现产品上线后的数据结构；"本次真实训练汇总"由实际练习会话实时聚合。`demo` 模式为本地启发式诊断，适合证明交互闭环与支架机制；真实模型输出与真实用户数据应在试点、问卷、诊断报告样例中持续补充。
