/**
 * 轻量中医知识图谱（内存邻接索引，无外部依赖）
 *
 * 关联关系：
 *   症状 → 适用穴位（indications/effect 文本命中症状关键词）
 *   穴位 → 归经（meridian 字段归一化）
 *   症状 → 泡脚调理方（关键词映射）
 *   体质 → 常见症状（manifestations 文本命中）
 *
 * 用途：RAG 向量召回后，沿图谱扩展关联节点，给大模型更丰富的关联上下文，
 *       并在前端展示「🔗 关联推理路径」，提升可解释性。
 * 红线：仅做科普关联推荐，不构成诊断推理。
 */
import { acupoints } from "@/lib/knowledge";
import constitutionJson from "@/../public/knowledge/constitution_symptoms.json";

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyRecord = Record<string, any>;

interface SymptomEntry {
  name: string;
  care_guide?: string;
  syndromes?: string;
}
interface ConstitutionEntry {
  name: string;
  manifestations?: string;
}

const symptoms = ((constitutionJson as AnyRecord).symptoms ?? []) as SymptomEntry[];
const constitutions = ((constitutionJson as AnyRecord).constitutions ?? []) as ConstitutionEntry[];

/** 经络归一化：从描述句里提取标准经络名 */
const MERIDIAN_NORM: Array<[RegExp, string]> = [
  [/肝/, "足厥阴肝经"],
  [/胆/, "足少阳胆经"],
  [/心包/, "手厥阴心包经"],
  [/三焦/, "手少阳三焦经"],
  [/胃/, "足阳明胃经"],
  [/大肠/, "手阳明大肠经"],
  [/脾/, "足太阴脾经"],
  [/肺/, "手太阴肺经"],
  [/肾/, "足少阴肾经"],
  [/心/, "手少阴心经"],
  [/膀胱/, "足太阳膀胱经"],
  [/小肠/, "手太阳小肠经"],
  [/任脉/, "任脉"],
  [/督脉/, "督脉"],
  [/奇穴/, "经外奇穴"],
];

function normalizeMeridian(raw: string): string {
  for (const [re, name] of MERIDIAN_NORM) if (re.test(raw)) return name;
  return raw.slice(0, 10);
}

/** 症状口语同义词，提升用户提问命中率 */
const SYMPTOM_ALIAS: Record<string, string[]> = {
  失眠: ["睡不着", "睡不好", "失眠", "多梦", "入睡困难", "睡眠差", "睡不踏实"],
  胸闷: ["胸闷", "胸口闷", "气短", "呼吸费力", "憋得慌"],
  两胁胀痛: ["胁痛", "胁胀", "两胁", "肋痛", "肋骨疼", "两肋"],
  易怒: ["易怒", "生气", "暴躁", "发火", "容易急"],
  头晕: ["头晕", "眩晕", "头昏", "头胀"],
  咽喉异物感: ["梅核气", "咽喉异物", "嗓子堵", "咽部不适", "喉咙有痰"],
  肩颈僵硬: ["肩颈", "脖子僵", "颈椎", "久坐", "肩酸", "肩膀酸", "颈肩"],
  叹气: ["叹气", "太息", "常叹气", "总想叹气"],
  口苦: ["口苦", "嘴里苦", "口中苦"],
};

/** 症状 → 泡脚调理方 */
const FOOTBATH_MAP: Array<[RegExp, string]> = [
  [/失眠|多梦|入睡|睡眠差|睡不踏实/, "合欢安神方"],
  [/手脚冰凉|怕冷|体寒|寒湿|发凉|关节冷/, "艾叶暖身方"],
  [/生气|压力|胸闷|焦虑|烦躁|胁胀|叹气|郁/, "玫瑰疏肝方"],
  [/胀气|湿气|健脾|消化|腹胀|积食|痰/, "陈皮理气方"],
  [/感冒|受凉|驱寒|淋雨|寒气/, "生姜驱寒方"],
];

export type GraphNodeKind = "symptom" | "acupoint" | "meridian" | "constitution" | "footbath";

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  name: string;
}

export interface GraphEdge {
  from: string;
  to: string;
  label: string;
}

export interface GraphExpandResult {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** 可读推理路径，注入 prompt + 前端展示 */
  paths: string[];
}

/** 从用户提问提取命中的症状 / 体质 / 泡脚方 */
function extractKeywords(userText: string): {
  symptoms: string[];
  constitutions: string[];
  footbaths: string[];
} {
  const text = String(userText ?? "");
  const hitSymptoms = new Set<string>();
  for (const s of symptoms) {
    const aliases = SYMPTOM_ALIAS[s.name] ?? [s.name];
    if (aliases.some((a) => text.includes(a))) hitSymptoms.add(s.name);
  }
  const hitConstitutions = new Set<string>();
  for (const c of constitutions) {
    const key = c.name.replace("质", "");
    if (key && text.includes(key)) hitConstitutions.add(c.name);
  }
  const hitFootbaths = new Set<string>();
  for (const [re, recipe] of FOOTBATH_MAP) {
    if (re.test(text)) hitFootbaths.add(recipe);
  }
  return {
    symptoms: Array.from(hitSymptoms),
    constitutions: Array.from(hitConstitutions),
    footbaths: Array.from(hitFootbaths),
  };
}

/**
 * 沿图谱扩展关联节点。
 * 输入用户提问，输出关联节点 + 边 + 可读推理路径。
 */
export function expandByGraph(userText: string): GraphExpandResult {
  const { symptoms: hitSym, constitutions: hitConst, footbaths: hitFoot } = extractKeywords(userText);

  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const pathSet = new Set<string>();

  const addNode = (n: GraphNode) => {
    if (!nodes.has(n.id)) nodes.set(n.id, n);
  };
  const addEdge = (e: GraphEdge) => {
    if (!edges.some((x) => x.from === e.from && x.to === e.to && x.label === e.label)) edges.push(e);
  };

  // 症状 → 适用穴位 → 归经
  for (const sym of hitSym) {
    const symNode: GraphNode = { id: `sym:${sym}`, kind: "symptom", name: sym };
    addNode(symNode);
    const aliases = SYMPTOM_ALIAS[sym] ?? [sym];
    const related = acupoints
      .filter(
        (a) =>
          aliases.some(
            (al) =>
              String(a.indications ?? "").includes(al) || String(a.effect ?? "").includes(al),
          ),
      )
      .slice(0, 3);
    for (const a of related) {
      const apNode: GraphNode = { id: `ap:${a.id}`, kind: "acupoint", name: a.name };
      addNode(apNode);
      addEdge({ from: symNode.id, to: apNode.id, label: "适用穴位" });
      const mer = normalizeMeridian(String(a.meridian ?? ""));
      const merNode: GraphNode = { id: `mer:${mer}`, kind: "meridian", name: mer };
      addNode(merNode);
      addEdge({ from: apNode.id, to: merNode.id, label: "归经" });
      pathSet.add(`${sym} → ${a.name}（适用穴位）→ ${mer}（归经）`);
    }
  }

  // 泡脚调理方：独立扩展，命中泡脚关键词即关联（不依赖症状名命中）
  if (hitFoot.length) {
    const FOOT_KEYWORDS = [
      "失眠", "多梦", "手脚冰凉", "怕冷", "体寒", "生气", "压力", "胸闷", "焦虑",
      "烦躁", "胀气", "湿气", "感冒", "受凉", "驱寒", "关节",
    ];
    const startKeyword = FOOT_KEYWORDS.find((k) => userText.includes(k)) ?? hitSym[0] ?? "不适";
    if (!hitSym.includes(startKeyword)) {
      addNode({ id: `sym:${startKeyword}`, kind: "symptom", name: startKeyword });
    }
    for (const recipe of hitFoot) {
      const fbNode: GraphNode = { id: `fb:${recipe}`, kind: "footbath", name: recipe };
      addNode(fbNode);
      addEdge({ from: `sym:${startKeyword}`, to: fbNode.id, label: "泡脚调理" });
      pathSet.add(`${startKeyword} → ${recipe}（泡脚调理）`);
    }
  }

  // 体质 → 常见症状
  for (const c of hitConst) {
    const cNode: GraphNode = { id: `const:${c}`, kind: "constitution", name: c };
    addNode(cNode);
    const entry = constitutions.find((x) => x.name === c);
    if (entry?.manifestations) {
      for (const sym of hitSym) {
        if (entry.manifestations.includes(sym)) {
          addEdge({ from: cNode.id, to: `sym:${sym}`, label: "常见表现" });
          pathSet.add(`${c} → ${sym}（常见表现）`);
        }
      }
    }
  }

  return {
    nodes: Array.from(nodes.values()),
    edges,
    paths: Array.from(pathSet).slice(0, 5),
  };
}

/** 格式化为注入 system prompt 的关联推理文本 */
export function formatGraphContext(result: GraphExpandResult): string {
  if (!result.paths.length) return "";
  const lines = result.paths.map((p, i) => `${i + 1}. ${p}`);
  return `【知识图谱关联推理（沿症状→穴位→归经→调理的关联扩展，仅作科普参考，非诊断依据）】\n${lines.join("\n")}`;
}
