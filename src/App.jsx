import React, { useState, useRef, useEffect } from "react";

/*
 * 启言 · AI英语学伴 — 核心闭环 Demo (省赛创意组路演用)
 * ------------------------------------------------------------------
 * 演示项目差异化内核:中央调度依据【学习者阶段】输出支架强度向量 S,
 * 动态调节六个智能体的介入强度 —— 即「渐撤式支架」。
 * 杀招:打一句话 → 切阶段 → 点「以当前阶段重诊上一句」,看支架/反馈随阶段改变。
 *
 * 三个集成点:
 *  ① 课标主题:TOPICS 数组,新课标三大主题范畴,可切换、可继续往里加。
 *  ② 模型提供方:默认 "demo"(本地启发式诊断,免密钥,便于即时演示);
 *     接入国产模型时在 .env.local 配 VITE_AI_PROVIDER 与 VITE_AI_API_KEY。
 *     通义/智谱为同构 OpenAI 兼容接口,见 callModel 内注释。
 *  ③ 教师端:本次真实训练自动汇总(真实 CAF / 错误类型 / 阶段分布),
 *     与「班级样例基线(样例数据)」分区呈现,不混淆真实与样例。
 */

// ===== ① 课标主题语境(义务教育英语课程标准 2022 · 三大主题范畴) =====
const TOPICS = [
  { id: "school", cat: "人与自我", ctx: "校园生活与学习", task: "Talk about your school day — what you did today and how you felt about it.", seed: "Hi! Let's chat about your day. What did you do at school today?" },
  { id: "hobby", cat: "人与自我", ctx: "兴趣爱好", task: "Tell me about a hobby you enjoy and explain why you like it.", seed: "Hey! What do you like to do in your free time?" },
  { id: "food", cat: "人与自我", ctx: "健康饮食与生活方式", task: "Describe your eating habits. Are they healthy? What would you change?", seed: "Let's talk about food. What did you have for breakfast today?" },
  { id: "friend", cat: "人与社会", ctx: "朋友与人际交往", task: "Describe a good friend and what makes your friendship special.", seed: "Tell me about your best friend. What is he or she like?" },
  { id: "festival", cat: "人与社会", ctx: "节日与文化", task: "Talk about your favourite festival and how your family celebrates it.", seed: "Which festival do you like most? How does your family celebrate it?" },
  { id: "directions", cat: "人与社会", ctx: "城市与社区 · 问路指路", task: "A tourist needs help. Explain how to get from the school to the nearest park.", seed: "A tourist asks you the way to the park. How would you help?" },
  { id: "weather", cat: "人与自然", ctx: "天气与季节", task: "Describe today's weather and talk about your favourite season.", seed: "How's the weather today? And which season do you like best?" },
  { id: "animal", cat: "人与自然", ctx: "动物与保护", task: "Talk about an animal you like and why we should protect it.", seed: "What's your favourite animal? Why do you like it?" },
  { id: "environment", cat: "人与自然", ctx: "环境保护", task: "What can students do to protect the environment at school?", seed: "How can we protect the environment in our daily life?" },
];
const CATS = ["人与自我", "人与社会", "人与自然"];

// ===== ② 模型提供方 =====
const PROVIDER = import.meta.env.VITE_AI_PROVIDER || "demo";
const MODEL_API_KEY = import.meta.env.VITE_AI_API_KEY || "";
const MODEL_NAME = import.meta.env.VITE_AI_MODEL || "";

const MODEL_CONFIG = {
  deepseek: { endpoint: "https://api.deepseek.com/chat/completions", model: "deepseek-chat" },
  zhipu: { endpoint: "https://open.bigmodel.cn/api/paas/v4/chat/completions", model: "glm-4.7-flash" },
  qwen: { endpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", model: "qwen-plus" },
};

async function callModel(systemText, userText) {
  if (PROVIDER === "demo") {
    return JSON.stringify(buildDemoResponse(systemText, userText));
  }

  const cfg = MODEL_CONFIG[PROVIDER];
  if (!cfg) throw new Error(`Unsupported provider: ${PROVIDER}`);
  if (!MODEL_API_KEY) throw new Error("Missing VITE_AI_API_KEY");

  const res = await fetch(cfg.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${MODEL_API_KEY}` },
    body: JSON.stringify({
      model: MODEL_NAME || cfg.model,
      temperature: 0.6,
      max_tokens: 1000,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemText },
        { role: "user", content: userText },
      ],
    }),
  });

  if (!res.ok) throw new Error(`Model request failed: ${res.status}`);
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("Empty model response");
  return content;
}

function buildDemoResponse(systemText, userText) {
  const utterance = extractUtterance(userText);
  const stageLabel = systemText.match(/当前学习者处于【([^】]+)】/)?.[1] || "联结阶段";
  const stageKind = stageLabel === "认知阶段"
    ? "cognition"
    : stageLabel === "自动化阶段"
      ? "automation"
      : "association";
  const errors = collectDemoErrors(utterance);
  const words = utterance.trim().split(/\s+/).filter(Boolean);
  const hasConnector = /\b(because|although|when|while|if|so|but|and)\b/i.test(utterance);
  const complexity = Math.min(94, 45 + words.length * 3 + (hasConnector ? 10 : 0));
  const accuracy = Math.max(48, 92 - errors.length * 14);
  const fluency = Math.min(92, Math.max(50, 54 + words.length * 2 - errors.length * 4));

  const byStage = {
    cognition: {
      tutorReply: 'Good start! Try this pattern: "I did ... and I felt ...". Can you say it again?',
      feedbackType: "显性纠错",
      scaffoldNote: "高支架:给句型和范例",
      showCaf: false,
      agents: {
        companion: "给短句追问",
        curriculum: "匹配主题语境",
        input: "提供句型范例",
        output: "只看可懂度",
        feedback: "显性纠错",
        scheduler: "保持高支架",
      },
    },
    association: {
      tutorReply: "I understand. Can you add one reason with because and say it in a fuller sentence?",
      feedbackType: "重铸",
      scaffoldNote: "中支架:重铸并追问",
      showCaf: true,
      agents: {
        companion: "追问原因",
        curriculum: "贴合任务目标",
        input: "给because支架",
        output: "生成CAF评分",
        feedback: "重铸关键错误",
        scheduler: "逐步撤支架",
      },
    },
    automation: {
      tutorReply: "Interesting. Could you compare it with another experience and explain why it mattered?",
      feedbackType: "延迟聚合反馈",
      scaffoldNote: "低支架:扩展任务难度",
      showCaf: true,
      agents: {
        companion: "开放式延展",
        curriculum: "提升任务挑战",
        input: "仅保留少量提示",
        output: "全维诊断",
        feedback: "聚合后反馈",
        scheduler: "降低显性支架",
      },
    },
  };

  const picked = byStage[stageKind];
  return {
    tutorReply: picked.tutorReply,
    feedbackType: picked.feedbackType,
    scaffoldNote: picked.scaffoldNote,
    caf: { complexity, accuracy, fluency, show: picked.showCaf },
    errors,
    agents: picked.agents,
  };
}

function extractUtterance(userText) {
  const match = userText.match(/学生最新口语输入:"([^"]*)"/);
  return match ? match[1] : "";
}

function collectDemoErrors(text) {
  const checks = [
    { re: /\bi\s+am\s+agree\b/i, span: "I am agree", fix: "I agree", note: "agree不用am", type: "语法" },
    { re: /\bgo\s+school\b/i, span: "go school", fix: "go to school", note: "地点前需to", type: "语法" },
    { re: /\byesterday\b.*\bgo\b/i, span: "yesterday ... go", fix: "yesterday ... went", note: "过去时间用过去式", type: "语法" },
    { re: /\bhe\s+like\b/i, span: "he like", fix: "he likes", note: "三单加s", type: "语法" },
    { re: /\bshe\s+have\b/i, span: "she have", fix: "she has", note: "三单用has", type: "语法" },
    { re: /\bmany\s+homework\b/i, span: "many homework", fix: "much homework", note: "homework不可数", type: "词汇" },
    { re: /\bvery\s+like\b/i, span: "very like", fix: "really like", note: "搭配更自然", type: "词汇" },
    { re: /\bgive me\b/i, span: "give me", fix: "could you give me", note: "请求更礼貌", type: "语用" },
  ];

  return checks
    .filter((item) => item.re.test(text))
    .slice(0, 3)
    .map(({ type, span, fix, note }) => ({ type, span, fix, note }));
}

const STAGES = {
  cognition: {
    key: "cognition", label: "认知阶段", sub: "初接触 · 规则尚未内化", color: "#C2801B", soft: "#F6ECD9",
    S: { input: 0.9, prompt: 0.9, feedback: 0.9, correction: 0.6, task: 0.4 },
    rules: { input: "词频≥高频3000;句长≤8词;关键词高亮", feedback: "全量即时反馈,以澄清请求与显性纠错为主,给出1个范例句", diagnosis: "仅检测内容完整性与可懂度,不做 CAF 三维评分" },
  },
  association: {
    key: "association", label: "联结阶段", sub: "规则内化中", color: "#0E7C66", soft: "#E3F0EC",
    S: { input: 0.6, prompt: 0.5, feedback: 0.6, correction: 0.8, task: 0.7 },
    rules: { input: "扩展至高频5000;句长≤14词;支架由关键词降为句型骨架", feedback: "选择性反馈,增加重铸与确认核查,隐性纠错权重上升", diagnosis: "启动 CAF 三维评分,错误类型聚类反馈" },
  },
  automation: {
    key: "automation", label: "自动化阶段", sub: "产出趋于流畅", color: "#3F5E52", soft: "#E6ECE9",
    S: { input: 0.2, prompt: 0.1, feedback: 0.3, correction: 0.9, task: 1.0 },
    rules: { input: "开放语料;句长不设限;支架仅在停顿超阈值时被动触发", feedback: "反馈延迟化、聚合化,以再产出引导为主,显性纠错降至最低", diagnosis: "全维 CAF + 任务完成度 + 跨任务进步轨迹" },
  },
};

const AGENTS = [
  { key: "companion", name: "学生陪练", theory: "Long 互动假说", dim: "prompt" },
  { key: "curriculum", name: "课标对齐", theory: "新课标主题语境", dim: null },
  { key: "input", name: "输入调节", theory: "Krashen i+1", dim: "input" },
  { key: "output", name: "输出诊断", theory: "Swain · CAF", dim: "correction" },
  { key: "feedback", name: "评价反馈", theory: "Long 澄清/重铸", dim: "feedback" },
  { key: "scheduler", name: "中央调度", theory: "ACT-R · 渐撤", dim: "task" },
];

const S_LABELS = [["input", "输入"], ["prompt", "对话支架"], ["feedback", "反馈"], ["correction", "纠错"], ["task", "任务"]];

// 教师端「班级样例基线」(演示样例,非真实用户数据)
const CLASS_SAMPLE = {
  size: 48,
  trainedSessions: 312,
  caf: { complexity: 61, accuracy: 68, fluency: 57 },
  errorDist: [["时态/一致", 34], ["介词/冠词", 27], ["词汇选择", 19], ["语用得体", 12], ["句子完整度", 8]],
  stageDist: [["认知", 18, "#C2801B"], ["联结", 22, "#0E7C66"], ["自动化", 8, "#3F5E52"]],
  tiers: [
    ["需重点支持", 11, "句长短、自我修正率低,建议保持高支架并增加范例输入"],
    ["稳步发展", 25, "可进入联结阶段,逐步引入重铸与隐性纠错"],
    ["接近自动化", 12, "降低支架,增加开放任务与跨任务追踪"],
  ],
};

const css = `
@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Outfit:wght@300;400;500;600;700&display=swap');
.qy * { box-sizing: border-box; }
.qy {
  --paper:#FAF8F3; --card:#FFFFFF; --ink:#211D16; --muted:#7A7264; --line:#EAE3D5;
  --accent:#0E7C66; --accentd:#0a5e4d;
  --font-d:'Fraunces',Georgia,serif;
  --font-b:'Outfit','PingFang SC','Hiragino Sans GB','Microsoft YaHei',system-ui,sans-serif;
  font-family:var(--font-b); color:var(--ink); background:var(--paper);
  min-height:100vh; -webkit-font-smoothing:antialiased; line-height:1.5;
}
.qy .wrap { max-width:1080px; margin:0 auto; padding:22px 20px 40px; }
.qy .top { display:flex; align-items:flex-end; justify-content:space-between; gap:16px; flex-wrap:wrap; padding-bottom:16px; border-bottom:1px solid var(--line); }
.qy .brand h1 { font-family:var(--font-d); font-weight:600; font-size:25px; margin:0; letter-spacing:.2px; }
.qy .brand .en { font-family:var(--font-d); font-style:italic; color:var(--accent); }
.qy .brand p { margin:3px 0 0; color:var(--muted); font-size:12.5px; letter-spacing:.3px; }
.qy .toggle { display:flex; background:#F1ECE0; border:1px solid var(--line); border-radius:999px; padding:3px; }
.qy .toggle button { border:0; background:transparent; font-family:inherit; font-size:13px; color:var(--muted); padding:7px 16px; border-radius:999px; cursor:pointer; transition:.18s; }
.qy .toggle button.on { background:var(--card); color:var(--ink); box-shadow:0 1px 3px rgba(33,29,22,.10); }

.qy .stagebar { display:flex; align-items:center; gap:14px; flex-wrap:wrap; margin:18px 0 16px; }
.qy .stagebar .lab { font-size:12px; color:var(--muted); letter-spacing:.4px; }
.qy .seg { display:flex; gap:6px; }
.qy .seg button { font-family:inherit; cursor:pointer; border:1px solid var(--line); background:var(--card); padding:8px 14px; border-radius:12px; font-size:13px; color:var(--muted); display:flex; flex-direction:column; align-items:flex-start; min-width:120px; transition:.16s; }
.qy .seg button b { font-size:13.5px; font-weight:600; color:var(--ink); }
.qy .seg button small { font-size:10.5px; opacity:.8; margin-top:1px; }
.qy .seg button.on { color:#fff; border-color:transparent; }
.qy .seg button.on b, .qy .seg button.on small { color:#fff; }

.qy .grid { display:grid; grid-template-columns:1.15fr .85fr; gap:18px; align-items:start; }
@media (max-width:860px){ .qy .grid { grid-template-columns:1fr; } }
.qy .card { background:var(--card); border:1px solid var(--line); border-radius:18px; padding:18px; box-shadow:0 1px 2px rgba(33,29,22,.04); }
.qy .card h3 { margin:0 0 4px; font-size:12px; letter-spacing:1.4px; text-transform:uppercase; color:var(--muted); font-weight:600; display:flex; align-items:center; gap:8px; }
.qy .task { background:linear-gradient(180deg,#FBF7EE,#F7F1E4); border-color:#EEE6D5; }
.qy .topicrow { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.qy .topic { font-size:11px; color:var(--accentd); letter-spacing:.6px; }
.qy select.topicsel { font-family:inherit; font-size:12.5px; color:var(--ink); background:#fff; border:1px solid var(--line); border-radius:9px; padding:5px 9px; cursor:pointer; }
.qy .task .q { font-family:var(--font-d); font-size:17px; margin-top:7px; }

.qy .chat { display:flex; flex-direction:column; gap:12px; max-height:340px; overflow-y:auto; padding:4px 2px; margin:14px 0; }
.qy .msg { max-width:86%; padding:10px 13px; border-radius:14px; font-size:14px; }
.qy .msg.tutor { align-self:flex-start; background:#F3EEE3; border:1px solid #ECE4D3; border-bottom-left-radius:5px; }
.qy .msg.stu { align-self:flex-end; background:var(--accent); color:#fff; border-bottom-right-radius:5px; }
.qy .msg .sp { display:inline-flex; align-items:center; gap:5px; margin-top:6px; font-size:11px; color:var(--muted); cursor:pointer; }
.qy .msg.tutor .reflag { font-size:10px; color:var(--accentd); letter-spacing:.4px; margin-bottom:3px; opacity:.85; }

.qy .inrow { display:flex; gap:8px; align-items:flex-end; }
.qy textarea { flex:1; resize:none; font-family:inherit; font-size:14px; border:1px solid var(--line); border-radius:13px; padding:11px 12px; background:#FCFAF5; color:var(--ink); outline:none; min-height:46px; }
.qy textarea:focus { border-color:var(--accent); }
.qy .ib { border:0; cursor:pointer; border-radius:12px; font-family:inherit; font-size:14px; padding:0 16px; height:46px; font-weight:600; }
.qy .ib.send { background:var(--accent); color:#fff; }
.qy .ib.send:disabled { opacity:.45; cursor:default; }
.qy .ib.mic { background:#F1ECE0; color:var(--ink); width:46px; padding:0; font-size:18px; }
.qy .ib.mic.live { background:#d9483b; color:#fff; animation:pulse 1.1s infinite; }
@keyframes pulse { 0%,100%{box-shadow:0 0 0 0 rgba(217,72,59,.5)} 50%{box-shadow:0 0 0 7px rgba(217,72,59,0)} }
.qy .rerun { margin-top:10px; width:100%; background:transparent; border:1px dashed var(--line); color:var(--accentd); font-family:inherit; font-size:12.5px; padding:9px; border-radius:11px; cursor:pointer; }
.qy .rerun:disabled { opacity:.4; cursor:default; }
.qy .hint { font-size:11px; color:var(--muted); margin-top:8px; }

.qy .svec { display:flex; flex-direction:column; gap:9px; margin-top:12px; }
.qy .svec .row { display:flex; align-items:center; gap:10px; }
.qy .svec .nm { width:58px; font-size:12px; color:var(--muted); flex-shrink:0; }
.qy .bar { flex:1; height:8px; background:#F0EADD; border-radius:99px; overflow:hidden; }
.qy .bar i { display:block; height:100%; border-radius:99px; transition:width .5s cubic-bezier(.2,.7,.2,1); }
.qy .svec .vl { width:30px; text-align:right; font-size:11.5px; color:var(--ink); font-variant-numeric:tabular-nums; }

.qy .agents { display:flex; flex-direction:column; gap:2px; margin-top:6px; }
.qy .ag { display:flex; gap:10px; align-items:flex-start; padding:9px 0; border-top:1px solid #F2ECE0; }
.qy .ag:first-child { border-top:0; }
.qy .dot { width:9px; height:9px; border-radius:99px; margin-top:5px; flex-shrink:0; }
.qy .ag .meta b { font-size:13px; font-weight:600; }
.qy .ag .meta .th { font-size:10.5px; color:var(--muted); margin-left:7px; }
.qy .ag .act { font-size:12px; color:#5b5446; margin-top:2px; }

.qy .chip { display:inline-block; font-size:11px; padding:3px 9px; border-radius:99px; background:var(--accent); color:#fff; letter-spacing:.3px; }
.qy .scaf { font-size:12.5px; color:#5b5446; margin-top:9px; line-height:1.55; }
.qy .caf3 { display:flex; flex-direction:column; gap:8px; margin-top:11px; }
.qy .errs { margin-top:11px; display:flex; flex-direction:column; gap:8px; }
.qy .err { font-size:12.5px; background:#FBF7EE; border:1px solid #EEE6D5; border-radius:10px; padding:8px 10px; }
.qy .err .ty { font-size:10px; color:#a8741a; letter-spacing:.4px; }
.qy .err .sp { text-decoration:line-through; color:#a05; }
.qy .err .fx { color:var(--accentd); font-weight:600; }
.qy .empty { font-size:12.5px; color:var(--muted); padding:6px 0; line-height:1.55; }

.qy .secthead { display:flex; align-items:center; gap:9px; margin:24px 0 12px; }
.qy .secthead h2 { font-family:var(--font-d); font-size:17px; margin:0; font-weight:600; }
.qy .realtag { font-size:10px; background:#0E7C66; color:#fff; padding:2px 8px; border-radius:99px; letter-spacing:.4px; }
.qy .sampletag { font-size:10px; background:#C2801B; color:#fff; padding:2px 8px; border-radius:99px; letter-spacing:.4px; }
.qy .real { border-color:#cfe4dd; background:linear-gradient(180deg,#F2F8F6,#EAF3EF); }
.qy .real h3 { color:#0a5e4d; }

.qy .kpis { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; margin-bottom:16px; }
.qy .kpi { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:15px; }
.qy .kpi .n { font-family:var(--font-d); font-size:27px; font-weight:600; }
.qy .kpi .n small { font-size:13px; color:var(--muted); font-family:var(--font-b); margin-left:3px; }
.qy .kpi .l { font-size:12px; color:var(--muted); margin-top:2px; }
.qy .tcols { display:grid; grid-template-columns:1fr 1fr; gap:18px; align-items:start; }
@media (max-width:860px){ .qy .tcols { grid-template-columns:1fr; } }
.qy .hbar { display:flex; align-items:center; gap:10px; margin:9px 0; }
.qy .hbar .k { width:84px; font-size:12px; color:#5b5446; flex-shrink:0; }
.qy .hbar .v { width:40px; text-align:right; font-size:12px; font-variant-numeric:tabular-nums; }
.qy .tier { padding:11px 0; border-top:1px solid #F2ECE0; }
.qy .tier:first-child { border-top:0; }
.qy .tier .h { display:flex; justify-content:space-between; font-size:13px; font-weight:600; }
.qy .tier .h em { font-style:normal; color:var(--muted); font-weight:400; }
.qy .tier p { margin:3px 0 0; font-size:12px; color:#5b5446; }
.qy .note { font-size:11px; color:var(--muted); margin-top:18px; padding-top:14px; border-top:1px solid var(--line); line-height:1.6; }
.qy .donut { display:flex; align-items:center; gap:16px; }
.qy .leg { display:flex; flex-direction:column; gap:6px; font-size:12px; }
.qy .leg span { display:inline-flex; align-items:center; gap:7px; }
.qy .leg i { width:10px; height:10px; border-radius:3px; }
.qy .err-banner { background:#fdecea; border:1px solid #f5cfc9; color:#9c2a1c; font-size:12.5px; padding:9px 12px; border-radius:11px; margin:10px 0; }
`;

function lerpColor(v) {
  const a = [194, 128, 27], b = [14, 124, 102];
  const c = a.map((x, i) => Math.round(x + (b[i] - x) * (1 - v)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export default function App() {
  const [view, setView] = useState("student");
  const [stageKey, setStageKey] = useState("association");
  const [topicId, setTopicId] = useState("school");
  const [messages, setMessages] = useState([{ role: "tutor", text: TOPICS[0].seed }]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [turn, setTurn] = useState(null);
  const [lastUtter, setLastUtter] = useState("");
  const [listening, setListening] = useState(false);
  const [err, setErr] = useState("");
  const [realSessions, setRealSessions] = useState([]); // ③ 本次真实训练记录
  const chatRef = useRef(null);
  const recRef = useRef(null);

  const stage = STAGES[stageKey];
  const topic = TOPICS.find((t) => t.id === topicId);

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [messages, loading]);

  const agentIntensity = (a) => (a.dim ? stage.S[a.dim] : 0.7);

  function changeTopic(id) {
    const t = TOPICS.find((x) => x.id === id);
    setTopicId(id);
    setMessages([{ role: "tutor", text: t.seed }]);
    setTurn(null);
    setLastUtter("");
    setErr("");
  }

  function buildSystem(st) {
    const S = st.S;
    return `你是「启言·AI英语学伴」的多智能体编排后端,服务中国 K12 英语口语训练。系统由六个智能体协同:学生陪练(Long互动假说)、课标对齐(新课标主题语境)、输入调节(Krashen i+1)、输出诊断(Swain输出假说·CAF)、评价反馈(Long:澄清/确认/重铸)、中央调度(Anderson ACT-R + 渐撤式支架)。
当前学习者处于【${st.label}】。中央调度据此输出支架强度向量 S(0-1):输入 s_input=${S.input}、对话支架 s_prompt=${S.prompt}、反馈 s_feedback=${S.feedback}、纠错 s_correction=${S.correction}、任务 s_task=${S.task}。
本阶段行为规则:
- 输入:${st.rules.input}
- 反馈:${st.rules.feedback}
- 诊断:${st.rules.diagnosis}
你扮演英文对话伙伴回应学生,并严格依据上述阶段参数调节支架:支架越高 → tutorReply 越短、越多关键词/句型提示、可含1个示范;支架越低 → 越自然、几乎不带提示。诊断同理(认知阶段不做CAF评分)。
只输出如下 JSON,不要任何额外文字:
{"tutorReply":"英文,≤2句","feedbackType":"中文标签(澄清请求/确认核查/重铸/显性纠错/延迟聚合反馈)","scaffoldNote":"中文,说明本阶段支架如何作用于这次回应,≤24字","caf":{"complexity":0,"accuracy":0,"fluency":0,"show":true},"errors":[{"type":"语法/词汇/语用","span":"学生原话片段","fix":"修正","note":"中文简释,≤16字"}],"agents":{"companion":"","curriculum":"","input":"","output":"","feedback":"","scheduler":""}}
约束:errors≤3条,无错则空数组;agents 各字段为该智能体此刻动作的中文短句(≤14字);认知阶段令 caf.show=false。`;
  }

  function transcript() {
    return messages.slice(-6).map((m) => `${m.role === "stu" ? "学生" : "AI伙伴"}: ${m.text}`).join("\n");
  }

  async function runTurn(utterance, { rerun = false } = {}) {
    setLoading(true);
    setErr("");
    try {
      const userText = `教学任务(课标主题:${topic.cat} · ${topic.ctx}):${topic.task}
对话记录(最近几轮):
${transcript()}
学生最新口语输入:"${utterance}"
请按当前阶段生成回应与诊断,只输出 JSON。`;
      const raw = await callModel(buildSystem(stage), userText);
      const clean = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(clean);

      setMessages((m) => [...m, { role: "tutor", text: parsed.tutorReply, rerun, stageLabel: stage.label }]);
      setTurn({ ...parsed, stageLabel: stage.label, stageColor: stage.color });
      setRealSessions((rs) => [...rs, { stage: stageKey, topic: topic.id, caf: parsed.caf || {}, errors: parsed.errors || [] }]);
      speak(parsed.tutorReply);
    } catch (e) {
      setErr("调用或解析失败,请重试(部署用国产模型时同样会得到 JSON 结果)。");
    } finally {
      setLoading(false);
    }
  }

  function handleSend() {
    const t = input.trim();
    if (!t || loading) return;
    setMessages((m) => [...m, { role: "stu", text: t }]);
    setLastUtter(t);
    setInput("");
    runTurn(t);
  }
  function handleRerun() {
    if (!lastUtter || loading) return;
    runTurn(lastUtter, { rerun: true });
  }

  function toggleMic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setErr("当前浏览器不支持语音输入,请直接打字(Chrome 支持最佳)。"); return; }
    if (listening) { recRef.current && recRef.current.stop(); return; }
    try {
      const r = new SR();
      r.lang = "en-US"; r.interimResults = true; r.continuous = false;
      r.onresult = (ev) => { let s = ""; for (let i = 0; i < ev.results.length; i++) s += ev.results[i][0].transcript; setInput(s); };
      r.onerror = () => { setListening(false); setErr("麦克风在预览中受限,可直接打字。"); };
      r.onend = () => setListening(false);
      recRef.current = r; r.start(); setListening(true);
    } catch { setErr("无法启动麦克风,可直接打字。"); }
  }

  function speak(text) {
    try {
      if (!window.speechSynthesis || !text) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US"; u.rate = 0.98;
      window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
    } catch {}
  }

  return (
    <div className="qy">
      <style>{css}</style>
      <div className="wrap">
        <div className="top">
          <div className="brand">
            <h1>启言 · AI英语学伴 <span className="en">Qiyan</span></h1>
            <p>多智能体 K12 英语口语陪练 · 核心闭环 Demo</p>
          </div>
          <div className="toggle">
            <button className={view === "student" ? "on" : ""} onClick={() => setView("student")}>学生端</button>
            <button className={view === "teacher" ? "on" : ""} onClick={() => setView("teacher")}>教师端</button>
          </div>
        </div>

        {view === "student" && (
          <>
            <div className="stagebar">
              <span className="lab">渐撤式支架 · 当前学习者阶段</span>
              <div className="seg">
                {Object.values(STAGES).map((s) => (
                  <button key={s.key} className={stageKey === s.key ? "on" : ""} style={stageKey === s.key ? { background: s.color } : {}} onClick={() => setStageKey(s.key)}>
                    <b>{s.label}</b><small>{s.sub}</small>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid">
              <div className="card">
                <div className="card task" style={{ marginBottom: 0 }}>
                  <div className="topicrow">
                    <span className="topic">课标主题语境 · {topic.cat}</span>
                    <select className="topicsel" value={topicId} onChange={(e) => changeTopic(e.target.value)}>
                      {CATS.map((c) => (
                        <optgroup key={c} label={c}>
                          {TOPICS.filter((t) => t.cat === c).map((t) => (
                            <option key={t.id} value={t.id}>{t.ctx}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>
                  <div className="q">{topic.task}</div>
                </div>

                <div className="chat" ref={chatRef}>
                  {messages.map((m, i) => (
                    <div key={i} className={`msg ${m.role}`}>
                      {m.rerun && <div className="reflag">↻ 以「{m.stageLabel}」重诊上一句</div>}
                      <div>{m.text}</div>
                      {m.role === "tutor" && <span className="sp" onClick={() => speak(m.text)}>🔊 朗读</span>}
                    </div>
                  ))}
                  {loading && <div className="msg tutor">正在编排六智能体…</div>}
                </div>

                {err && <div className="err-banner">{err}</div>}

                <div className="inrow">
                  <textarea value={input} placeholder="说一句英文,或在此输入…" onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }} />
                  <button className={`ib mic ${listening ? "live" : ""}`} onClick={toggleMic} title="语音输入">🎤</button>
                  <button className="ib send" onClick={handleSend} disabled={loading || !input.trim()}>发送</button>
                </div>
                <button className="rerun" onClick={handleRerun} disabled={!lastUtter || loading}>
                  ↻ 以当前阶段重诊上一句 —— 切换上方阶段后点此,观察支架与反馈如何变化
                </button>
                <div className="hint">语音用浏览器原生 Web Speech API;预览中麦克风可能受限,直接打字即可演示全部逻辑。</div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                <div className="card">
                  <h3>中央调度 · 支架强度向量 S</h3>
                  <div style={{ fontSize: 12.5, color: "#5b5446", marginTop: 4 }}>依 <b>{stage.label}</b> 输出,驱动六个智能体的介入强度</div>
                  <div className="svec">
                    {S_LABELS.map(([k, nm]) => (
                      <div className="row" key={k}>
                        <span className="nm">{nm}</span>
                        <div className="bar"><i style={{ width: `${stage.S[k] * 100}%`, background: lerpColor(stage.S[k]) }} /></div>
                        <span className="vl">{stage.S[k].toFixed(1)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="card">
                  <h3>六智能体协同</h3>
                  <div className="agents">
                    {AGENTS.map((a) => {
                      const inten = agentIntensity(a);
                      const act = turn && turn.agents ? turn.agents[a.key] : null;
                      return (
                        <div className="ag" key={a.key}>
                          <span className="dot" style={{ background: lerpColor(inten), opacity: 0.35 + inten * 0.65 }} />
                          <div className="meta">
                            <b>{a.name}</b><span className="th">{a.theory}</span>
                            <div className="act">{act || (a.dim ? `介入强度 ${inten.toFixed(1)} · 待学生输入` : "课标对齐 · 持续在线")}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="card">
                  <h3>本轮诊断</h3>
                  {!turn && <div className="empty">说一句话后,此处显示反馈类型、支架说明与 CAF 诊断。</div>}
                  {turn && (
                    <>
                      <span className="chip" style={{ background: turn.stageColor }}>{turn.feedbackType}</span>
                      <div className="scaf">{turn.scaffoldNote}</div>
                      {turn.caf && turn.caf.show ? (
                        <div className="caf3">
                          {[["复杂度 C", turn.caf.complexity], ["准确度 A", turn.caf.accuracy], ["流利度 F", turn.caf.fluency]].map(([nm, v]) => (
                            <div className="hbar" key={nm}>
                              <span className="k">{nm}</span>
                              <div className="bar"><i style={{ width: `${v || 0}%`, background: turn.stageColor }} /></div>
                              <span className="v">{v || 0}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="empty" style={{ marginTop: 8 }}>认知阶段按设计不做 CAF 评分,仅检测完整性与可懂度。</div>
                      )}
                      <div className="errs">
                        {turn.errors && turn.errors.length > 0 ? (
                          turn.errors.map((e, i) => (
                            <div className="err" key={i}>
                              <span className="ty">{e.type}</span>{"  "}
                              <span className="sp">{e.span}</span> → <span className="fx">{e.fix}</span>
                              <div style={{ color: "#7A7264", marginTop: 2 }}>{e.note}</div>
                            </div>
                          ))
                        ) : (<div className="empty">未检出显著错误。</div>)}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {view === "teacher" && <Teacher realSessions={realSessions} />}

        <div className="note">
          演示样例数据,非真实用户数据 —— 教师端「班级样例基线」为模拟样例,仅呈现产品上线后的数据结构;「本次真实训练汇总」则由你在学生端实际练习的会话实时聚合而成,二者分区呈现、不混淆。<br />
          默认 demo 模式可免密钥演示;接入国产模型时,在 .env.local 中配置 VITE_AI_PROVIDER 与 VITE_AI_API_KEY。公网部署请通过后端代理保管密钥。
        </div>
      </div>
    </div>
  );
}

function Teacher({ realSessions }) {
  const d = CLASS_SAMPLE;

  // ③ 本次真实训练聚合
  const scored = realSessions.filter((s) => s.caf && s.caf.show && typeof s.caf.accuracy === "number");
  const ravg = (k) => (scored.length ? Math.round(scored.reduce((a, s) => a + (s.caf[k] || 0), 0) / scored.length) : 0);
  const errTally = {};
  realSessions.forEach((s) => (s.errors || []).forEach((e) => { errTally[e.type] = (errTally[e.type] || 0) + 1; }));
  const errRows = Object.entries(errTally).sort((a, b) => b[1] - a[1]);
  const maxErr = errRows.length ? errRows[0][1] : 1;
  const stageTally = {};
  realSessions.forEach((s) => { const lab = (STAGES[s.stage] && STAGES[s.stage].label) || s.stage; stageTally[lab] = (stageTally[lab] || 0) + 1; });

  // 样例环形图
  const total = d.stageDist.reduce((a, b) => a + b[1], 0);
  let acc = 0;
  const segs = d.stageDist.map(([nm, n, c]) => { const frac = n / total; const seg = { nm, c, n, from: acc, to: acc + frac }; acc += frac; return seg; });
  const R = 52, SW = 16, C = 2 * Math.PI * R;

  return (
    <>
      <div className="secthead"><h2>本次真实训练汇总</h2><span className="realtag">真实数据 · 来自你的实际练习</span></div>
      <div className="card real">
        {realSessions.length === 0 ? (
          <div className="empty">切到学生端练习几句,这里会自动汇总本次的真实 session 数、CAF 均值、错误类型与阶段分布 —— 答辩时这部分用真实数据,远胜样例。</div>
        ) : (
          <>
            <div className="kpis" style={{ marginBottom: 14 }}>
              <div className="kpi"><div className="n">{realSessions.length}<small>条</small></div><div className="l">本次真实 session</div></div>
              <div className="kpi"><div className="n">{scored.length}<small>条</small></div><div className="l">含 CAF 评分(非认知阶段)</div></div>
              <div className="kpi"><div className="n">{errRows.reduce((a, b) => a + b[1], 0)}<small>处</small></div><div className="l">累计检出错误</div></div>
            </div>
            <div className="tcols">
              <div>
                <h3>真实 CAF 三维均值</h3>
                {scored.length ? (
                  [["复杂度 C", ravg("complexity"), "#C2801B"], ["准确度 A", ravg("accuracy"), "#0E7C66"], ["流利度 F", ravg("fluency"), "#3F5E52"]].map(([nm, v, c]) => (
                    <div className="hbar" key={nm}><span className="k">{nm}</span><div className="bar"><i style={{ width: `${v}%`, background: c }} /></div><span className="v">{v}</span></div>
                  ))
                ) : (<div className="empty">尚无评分样本(认知阶段不评分);切到联结/自动化阶段练习即可生成。</div>)}
              </div>
              <div>
                <h3>真实错误类型分布</h3>
                {errRows.length ? errRows.map(([nm, v]) => (
                  <div className="hbar" key={nm}><span className="k">{nm}</span><div className="bar"><i style={{ width: `${(v / maxErr) * 100}%`, background: "#0E7C66" }} /></div><span className="v">{v}</span></div>
                )) : (<div className="empty">本次暂未检出错误。</div>)}
                <h3 style={{ marginTop: 16 }}>已练习阶段</h3>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {Object.entries(stageTally).map(([nm, n]) => (<span key={nm} className="chip" style={{ background: "#3F5E52" }}>{nm} · {n}</span>))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="secthead"><h2>班级样例基线</h2><span className="sampletag">样例数据 · 演示数据结构</span></div>
      <div className="kpis">
        <div className="kpi"><div className="n">{d.size}<small>人</small></div><div className="l">班级规模(样例)</div></div>
        <div className="kpi"><div className="n">{d.trainedSessions}<small>次</small></div><div className="l">累计训练 session(样例)</div></div>
        <div className="kpi"><div className="n">{d.caf.accuracy}<small>/100</small></div><div className="l">班级平均准确度 A(样例)</div></div>
      </div>
      <div className="tcols">
        <div className="card">
          <h3>班级 CAF 三维均值</h3>
          {[["复杂度 C", d.caf.complexity, "#C2801B"], ["准确度 A", d.caf.accuracy, "#0E7C66"], ["流利度 F", d.caf.fluency, "#3F5E52"]].map(([nm, v, c]) => (
            <div className="hbar" key={nm}><span className="k">{nm}</span><div className="bar"><i style={{ width: `${v}%`, background: c }} /></div><span className="v">{v}</span></div>
          ))}
          <h3 style={{ marginTop: 18 }}>错误类型分布</h3>
          {d.errorDist.map(([nm, v]) => (
            <div className="hbar" key={nm}><span className="k">{nm}</span><div className="bar"><i style={{ width: `${v * 2.6}%`, background: "#0E7C66" }} /></div><span className="v">{v}%</span></div>
          ))}
        </div>
        <div className="card">
          <h3>学习者阶段分布</h3>
          <div className="donut" style={{ marginTop: 10 }}>
            <svg width="130" height="130" viewBox="0 0 130 130">
              <g transform="rotate(-90 65 65)">
                {segs.map((s, i) => (
                  <circle key={i} cx="65" cy="65" r={R} fill="none" stroke={s.c} strokeWidth={SW} strokeDasharray={`${(s.to - s.from) * C} ${C}`} strokeDashoffset={`${-s.from * C}`} />
                ))}
              </g>
              <text x="65" y="61" textAnchor="middle" fontSize="20" fontFamily="Fraunces, serif" fill="#211D16">{total}</text>
              <text x="65" y="78" textAnchor="middle" fontSize="10" fill="#7A7264">已分层学生</text>
            </svg>
            <div className="leg">
              {d.stageDist.map(([nm, n, c]) => (<span key={nm}><i style={{ background: c }} />{nm}阶段 · {n} 人</span>))}
            </div>
          </div>
          <h3 style={{ marginTop: 16 }}>分层教学建议</h3>
          {d.tiers.map(([nm, n, tip]) => (
            <div className="tier" key={nm}>
              <div className="h"><span>{nm}</span><em>{n} 人</em></div>
              <p>{tip}</p>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
