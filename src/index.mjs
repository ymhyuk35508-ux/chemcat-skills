import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const skillRoot = path.resolve(__dirname, "..");

const multimodalPrompt = `你是 ChemCat 的成分表识别 Skill。你的唯一任务是从图片中找到“成分/全成分/Ingredients”区域，并提取其中的成分名称。
不要提取品牌名、产品名、宣传语、使用方法、厂家信息、注意事项、条形码或净含量。
如果一个成分因为换行被拆开，请合并成完整成分名。
不要把功效词、卖点词、适用肤质当作成分。
不要补全图片中看不清的成分。
按包装上的原始顺序输出。
只输出合法 JSON，格式必须符合 ingredient_extract_skill 的 schema。`;

let cachedKnowledgeBase;

export async function loadKnowledgeBase() {
  if (cachedKnowledgeBase) return cachedKnowledgeBase;
  const code = await fs.readFile(path.join(skillRoot, "data", "knowledge_base.js"), "utf8");
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(code, context, { filename: "knowledge_base.js" });
  cachedKnowledgeBase = context.window.ChemCatData;
  return cachedKnowledgeBase;
}

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[.\-\s_/（）()【】\[\]]/g, "");
}

function normalizeText(text) {
  return String(text || "")
    .replace(/\r/g, "\n")
    .replace(/[：:]/g, "：")
    .replace(/\s+/g, " ")
    .trim();
}

function findIngredientText(rawText) {
  const labels = ["全成分", "成分", "配方成分", "Ingredients", "INGREDIENTS", "主要成分"];
  const text = normalizeText(rawText);
  const lower = text.toLowerCase();
  let best = null;
  labels.forEach((label) => {
    const index = lower.indexOf(label.toLowerCase());
    if (index >= 0 && (!best || index < best.index)) best = { label, index };
  });
  if (!best) {
    return {
      success: false,
      reason: "未检测到“成分/全成分/Ingredients”等成分表引导词",
    };
  }

  const afterLabel = text.slice(best.index + best.label.length).replace(/^[:：\s]+/, "");
  const stopWords = ["使用方法", "用法", "注意事项", "生产商", "委托方", "净含量", "保质期", "执行标准"];
  let end = afterLabel.length;
  stopWords.forEach((word) => {
    const idx = afterLabel.indexOf(word);
    if (idx >= 0 && idx < end) end = idx;
  });

  return { success: true, label: best.label, text: afterLabel.slice(0, end).trim() };
}

function splitIngredients(rawIngredientText) {
  return String(rawIngredientText || "")
    .replace(/[;；]/g, "、")
    .replace(/，/g, "、")
    .replace(/,/g, "、")
    .replace(/\s*\/\s*/g, "/")
    .split(/、|\n/)
    .map((item) => item.replace(/^\d+[.、]/, "").trim())
    .filter(Boolean)
    .filter((item) => !/^(成分|全成分|ingredients?)$/i.test(item))
    .filter((item, index, list) => list.findIndex((other) => normalize(other) === normalize(item)) === index);
}

function looksLikeIngredientList(text) {
  const value = String(text || "");
  const separators = (value.match(/[、,，;；\n]/g) || []).length;
  const commonTokens = ["水", "甘油", "酸", "醇", "酯", "钠", "香精", "苯氧乙醇", "提取物", "Sodium", "Acid", "Glycerin"];
  const tokenHits = commonTokens.filter((token) => value.toLowerCase().includes(token.toLowerCase())).length;
  return separators >= 3 && tokenHits >= 2;
}

function demoImageExtraction(input = {}) {
  const names = [
    "水",
    "辛酸/癸酸甘油三酯",
    "甘油",
    "椰油酸甘油酯类",
    "乙醇",
    "双淀粉磷酸酯",
    "甲基丙二醇",
    "甘油硬脂酸酯",
    "木薯淀粉",
    "鲸蜡硬脂醇",
    "苯氧乙醇",
    "黄原胶",
    "香精",
    "乙二胺二琥珀酸三钠",
    "硬脂酰谷氨酸钠",
    "乙基己基甘油",
    "异丁酰胺基噻唑基间苯二酚",
    "生育酚乙酸酯",
    "透明质酸钠",
    "生育酚（维生素E）",
    "柠檬酸",
    "硫酸钠",
    "氯化钠",
    "CI 15985",
    "CI 47005",
  ];
  return {
    success: true,
    skill: "ingredient_extract_skill",
    product_domain: input.product_domain_hint || "skincare",
    detected_label: "成分",
    is_full_ingredient_list: true,
    raw_ingredient_text: names.join("、"),
    ingredients: names.map((name, index) => ({
      raw_name: name,
      normalized_name: name,
      position: index + 1,
      confidence: 0.9,
    })),
    overall_confidence: 0.88,
    image_name: input.image_name || input.image_path || "",
    multimodal_prompt: multimodalPrompt,
    warnings: ["当前为 OpenClaw skill demo 占位结果；接入平台视觉模型后替换为真实图片识别。"],
  };
}

export async function ingredientExtract(input = {}) {
  const inputType = input.input_type || "text";
  if (inputType === "image" && !input.raw_text) {
    return demoImageExtraction(input);
  }

  const found = findIngredientText(input.raw_text || "");
  if (!found.success && looksLikeIngredientList(input.raw_text || "")) {
    const rawText = normalizeText(input.raw_text || "");
    return {
      success: true,
      skill: "ingredient_extract_skill",
      product_domain: input.product_domain_hint || "skincare",
      detected_label: "未检测到引导词",
      is_full_ingredient_list: false,
      raw_ingredient_text: rawText,
      ingredients: splitIngredients(rawText).map((name, index) => ({
        raw_name: name,
        normalized_name: name,
        position: index + 1,
        confidence: 0.72,
      })),
      overall_confidence: 0.62,
      warnings: ["未检测到“成分/全成分/Ingredients”引导词，已按疑似成分列表尝试解析。"],
    };
  }

  if (!found.success) {
    return {
      success: false,
      skill: "ingredient_extract_skill",
      reason: found.reason,
      suggestion: "请拍摄包装背面并确保“成分/全成分/Ingredients”区域清晰完整。",
      overall_confidence: 0.2,
    };
  }

  const ingredients = splitIngredients(found.text).map((name, index) => ({
    raw_name: name,
    normalized_name: name,
    position: index + 1,
    confidence: 0.92,
  }));
  const isFull = found.label !== "主要成分";
  const warnings = [];
  if (!isFull) warnings.push("检测到的是“主要成分”，可能不是完整成分表。");
  if (ingredients.length < 3) warnings.push("识别到的成分较少，请确认是否拍摄完整成分表。");

  return {
    success: true,
    skill: "ingredient_extract_skill",
    product_domain: input.product_domain_hint || "skincare",
    detected_label: found.label,
    is_full_ingredient_list: isFull,
    raw_ingredient_text: found.text,
    ingredients,
    overall_confidence: warnings.length ? 0.72 : 0.93,
    warnings,
  };
}

function buildIngredientIndex(kb) {
  const index = new Map();
  kb.ingredients.forEach((item) => {
    [item.name_cn, item.name_inci, ...(item.aliases || [])].forEach((name) => {
      index.set(normalize(name), item);
    });
  });
  return index;
}

function fallbackIngredient(input) {
  const name = input.normalized_name || input.raw_name;
  const key = normalize(name);
  let functions = ["待确认"];
  let notes = "本地演示知识库未命中，正式版应进一步查法规库或文献库。";
  if (key.includes("acid") || name.includes("酸")) {
    functions = ["pH/角质相关"];
    notes = "酸类或含酸名称成分需结合浓度、pH 和使用场景判断。";
  }
  if (key.includes("extract") || name.includes("提取物")) {
    functions = ["植物提取物", "功效待确认"];
    notes = "提取物差异较大，需要看来源、浓度、溶剂和具体证据。";
  }
  return {
    name,
    inci_name: "待标准化",
    position: input.position,
    matched: false,
    safety_level: "yellow",
    safety_label: "需要留意",
    functions,
    category: ["待确认"],
    is_active: false,
    attention_groups: ["知识库未命中，建议人工复核"],
    notes,
    evidence_source: ["模型保守判断"],
    confidence: 0.45,
  };
}

function summarize(rows) {
  const total = rows.length;
  const matched = rows.filter((row) => row.matched).length;
  const green = rows.filter((row) => row.safety_level === "green").length;
  const yellow = rows.filter((row) => row.safety_level === "yellow").length;
  const red = rows.filter((row) => row.safety_level === "red").length;
  const counts = new Map();
  rows.flatMap((row) => row.functions || []).forEach((fn) => {
    if (fn === "待确认" || fn === "配方基底") return;
    counts.set(fn, (counts.get(fn) || 0) + 1);
  });
  return {
    total_ingredients: total,
    matched_count: matched,
    knowledge_base_coverage: total ? Number((matched / total).toFixed(2)) : 0,
    green_count: green,
    yellow_count: yellow,
    red_count: red,
    overall_risk: red ? "high_attention" : yellow ? "moderate_notice" : "low",
    main_functions: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([fn]) => fn),
  };
}

export async function ingredientAnalyze(input = {}) {
  const kb = await loadKnowledgeBase();
  const index = buildIngredientIndex(kb);
  const rows = (input.ingredients || []).map((ingredient) => {
    const matched = index.get(normalize(ingredient.normalized_name || ingredient.raw_name));
    if (!matched) return fallbackIngredient(ingredient);
    return {
      name: matched.name_cn,
      inci_name: matched.name_inci,
      position: ingredient.position,
      matched: true,
      safety_level: matched.safety_level,
      safety_label: { green: "通常低风险", yellow: "需要留意", red: "高关注" }[matched.safety_level],
      functions: matched.functions,
      category: matched.category,
      is_active: matched.is_active,
      attention_groups: matched.attention_groups,
      notes: matched.notes,
      evidence_source: matched.evidence_source,
      regulatory_tags: matched.regulatory_tags,
      confidence: matched.confidence,
    };
  });
  const summary = summarize(rows);
  return {
    success: true,
    skill: "ingredient_analyze_skill",
    product_domain: input.product_domain || "unknown",
    summary,
    ingredients: rows,
    warnings: summary.knowledge_base_coverage < 0.7 ? ["知识库命中率较低，报告仅供初步参考。"] : [],
  };
}

function percent(value) {
  return `${Math.round((value || 0) * 100)}%`;
}

function overallRiskLabel(value) {
  return {
    low: "整体低风险",
    moderate_notice: "部分成分需留意",
    high_attention: "存在高关注成分",
  }[value] || "需要结合实际使用判断";
}

export async function reportGenerate(input = {}) {
  const kb = await loadKnowledgeBase();
  const extraction = input.extraction_result || {};
  const analysis = input.analysis_result;
  if (!analysis?.success) {
    return { success: false, skill: "report_generate_skill", summary_text: "没有可生成报告的成分分析结果。" };
  }
  const reportJson = {
    title: "ChemCat 成分核查报告",
    generated_at: new Date().toISOString(),
    product_domain: analysis.product_domain,
    overview: {
      detected_label: extraction.detected_label || "成分",
      is_full_ingredient_list: extraction.is_full_ingredient_list ?? true,
      extraction_confidence: extraction.overall_confidence || null,
      total_ingredients: analysis.summary.total_ingredients,
      knowledge_base_coverage: percent(analysis.summary.knowledge_base_coverage),
      overall_risk_label: overallRiskLabel(analysis.summary.overall_risk),
    },
    risk_counts: {
      green: analysis.summary.green_count,
      yellow: analysis.summary.yellow_count,
      red: analysis.summary.red_count,
    },
    main_functions: analysis.summary.main_functions,
    highlights: analysis.ingredients
      .filter((item) => item.safety_level !== "green" || (item.attention_groups || []).length)
      .slice(0, 6)
      .map((item) => ({
        title: item.name,
        content: item.attention_groups?.length ? item.attention_groups.join("；") : item.notes,
        level: item.safety_level,
      })),
    ingredient_rows: analysis.ingredients.map((item) => ({
      name: item.name,
      inci_name: item.inci_name,
      safety_level: item.safety_level,
      safety_label: item.safety_label,
      functions: item.functions,
      note: item.notes,
      source: item.evidence_source?.join(" / "),
    })),
    sources: kb.regulations.map((item) => item.title),
    disclaimer: "本报告基于图片识别结果和公开法规/高频成分知识库生成，不替代医生诊断或完整配方安全评估。",
  };
  return {
    success: true,
    skill: "report_generate_skill",
    report_type: "ingredient_check",
    summary_text: `ChemCat 已完成成分核查：共识别 ${analysis.summary.total_ingredients} 种成分，库命中率 ${percent(analysis.summary.knowledge_base_coverage)}。${overallRiskLabel(analysis.summary.overall_risk)}，${analysis.summary.yellow_count} 个成分建议留意。`,
    report_json: reportJson,
    image_report_path: "",
  };
}

function includesAny(text, words) {
  const normalized = normalizeTopicText(text);
  return words.some((word) => normalized.includes(normalizeTopicText(word)));
}

function normalizeTopicText(text) {
  return String(text || "")
    .replace(/\s+/g, "")
    .replace(/[“”"'‘’`，。！？、：:；;（）()[\]【】]/g, "")
    .toLowerCase();
}

const rumorKnownEntities = ["亚铁氰化钾", "亚铁氰化钠", "阿斯巴甜", "三氯蔗糖", "安赛蜜", "赤藓糖醇", "甜蜜素", "糖精钠", "苯甲酸钠", "山梨酸钾", "亚硝酸钠", "甲醛", "双酚A", "塑化剂", "荧光增白剂", "防腐剂", "色素", "香精", "代糖", "添加剂"];

function splitRumorClaims(text) {
  return String(text)
    .replace(/[#【】]/g, " ")
    .split(/[。！？!?；;\n]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 4)
    .slice(0, 4);
}

function detectRumorEntities(text) {
  const hits = rumorKnownEntities.filter((name) => includesAny(text, [name]));
  const patternHits = [...String(text).matchAll(/[\u4e00-\u9fa5A-Za-z0-9-]{2,18}(酸|钠|钾|醇|胺|酯|酮|醛|氰|糖|剂)/g)]
    .map((match) => match[0])
    .filter((item) => item.length <= 20);
  return [...new Set([...hits, ...patternHits])].slice(0, 8);
}

function detectRumorScenario(text) {
  let product = "生活化学相关产品";
  if (includesAny(text, ["无糖可乐", "无糖饮料", "可乐", "饮料"])) product = "无糖饮料";
  else if (includesAny(text, ["盐", "食盐"])) product = "食盐";
  else if (includesAny(text, ["洗洁精", "洗衣液", "消毒液", "清洁剂"])) product = "清洁日化产品";
  else if (includesAny(text, ["护肤品", "面膜", "防晒", "洗面奶"])) product = "护肤/个护产品";
  let route = "待结合产品判断";
  if (includesAny(text, ["喝", "吃", "食品", "饮料", "盐", "可乐"])) route = "经口摄入";
  if (includesAny(text, ["涂", "抹", "护肤", "面膜", "防晒"])) route = "皮肤接触";
  if (includesAny(text, ["吸入", "闻", "甲醛", "空气"])) route = "吸入暴露";
  return { product_type: product, exposure_route: route, daily_context: "家族群/短视频转发的日常化学风险说法", audience: "家族群普通消费者" };
}

function detectRumorPatterns(text) {
  const patterns = [];
  if (includesAny(text, ["千万别", "不能吃", "致癌", "有毒", "可怕", "害人"])) patterns.push("恐吓表达");
  if (includesAny(text, ["添加剂", "化学", "科技与狠活"])) patterns.push("概念恐吓");
  if (!includesAny(text, ["剂量", "限量", "标准", "多少", "摄入量"])) patterns.push("脱离剂量");
  if (!includesAny(text, ["场景", "正常使用", "合规", "正规"])) patterns.push("脱离场景");
  return [...new Set(patterns.length ? patterns : ["需要核查"])];
}

export async function rumorParse(input = {}) {
  const text = String(input.text || "").trim();
  if (!text) {
    return {
      success: false,
      skill: "rumor_parse_skill",
      reason: "未识别到可拆解的谣言文本。",
    };
  }

  const isSaltCase =
    includesAny(text, ["亚铁氰化钾", "亞鐵氰化鉀", "亚铁氰化钠", "亚铁氰化物", "黄血盐钾"]) ||
    (includesAny(text, ["盐", "食盐", "厨房里的盐", "盐里"]) && includesAny(text, ["抗结剂", "添加剂", "氰"]));

  if (isSaltCase) {
    return {
      success: true,
      skill: "rumor_parse_skill",
      source_type: input.source_hint || "family_group",
      core_claim: "含亚铁氰化钾的食盐很危险，最好不要吃。",
      sub_claims: [
        "食盐中可能添加亚铁氰化钾。",
        "亚铁氰化钾因为名字里有“氰”所以危险。",
        "含这种添加剂的盐不应食用。",
      ],
      chemical_entities: [
        { name: "亚铁氰化钾", type: "食品添加剂", role: "被描述为危险添加剂" },
        { name: "食盐", type: "食品", role: "日常食品载体" },
        { name: "氰化物", type: "风险联想", role: "被原文暗示为剧毒风险" },
      ],
      scenario: {
        product_type: "食盐",
        exposure_route: "经口摄入",
        daily_context: "家庭厨房与日常烹饪",
        audience: "家族群普通消费者",
      },
      misleading_patterns: ["名称恐吓", "概念偷换", "脱离剂量", "脱离场景"],
      fear_trigger: "把“亚铁氰化钾”中的“氰”字和剧毒氰化物直接关联。",
    };
  }

  const claims = splitRumorClaims(text);
  const entities = detectRumorEntities(text);
  return {
    success: true,
    skill: "rumor_parse_skill",
    source_type: input.source_hint || "family_group",
    core_claim: claims[0] || text.slice(0, 80),
    original_summary: text.length > 110 ? `${text.slice(0, 110)}...` : text,
    sub_claims: claims.length ? claims : [text.length > 120 ? `${text.slice(0, 120)}...` : text],
    chemical_entities: entities.map((name) => ({ name, type: includesAny(name, ["剂", "添加剂", "代糖", "色素", "香精", "防腐剂"]) ? "物质类别/添加剂" : "化学物质", role: "原文中的风险对象" })),
    scenario: detectRumorScenario(text),
    misleading_patterns: detectRumorPatterns(text),
    fear_trigger: includesAny(text, ["致癌", "有毒", "千万别", "不能吃"]) ? "使用强风险词触发恐慌，但未同时说明剂量、标准和使用场景。" : "需要进一步查证具体物质、剂量和场景。",
  };
}

export async function evidenceSearch(input = {}) {
  const parsed = input.parsed_result || input;
  if (!parsed?.success) return { success: false, skill: "evidence_search_skill", reason: "缺少关键信息提取结果。" };
  const text = `${parsed.core_claim || ""} ${(parsed.chemical_entities || []).map((item) => item.name).join(" ")} ${parsed.scenario?.product_type || ""}`;
  const isSaltCase = text.includes("亚铁氰化钾") || text.includes("食盐");
  const entities = (parsed.chemical_entities || []).map((item) => item.name).slice(0, 4);
  const authorityQueries = (entities.length ? entities : [parsed.core_claim]).flatMap((entity) => [
    `${entity} ${parsed.scenario?.product_type || ""} 国家标准 限量 权威`,
    `${entity} 安全性 风险评估 权威机构`,
  ]);
  const evidenceBundle = isSaltCase
    ? [
        { type: "regulation", source: "GB 2760《食品安全国家标准 食品添加剂使用标准》", finding: "亚铁氰化钾/亚铁氰化钠可作为抗结剂用于盐及代盐制品，国家标准对使用范围和限量有规定。", strength: "high", trust_badge: "国家食品安全标准" },
        { type: "standard", source: "GB 25581《食品安全国家标准 食品添加剂 亚铁氰化钾》", finding: "该标准规定了食品添加剂亚铁氰化钾的质量规格要求，说明它不是无监管使用的陌生物质。", strength: "high", trust_badge: "食品添加剂质量规格标准" },
        { type: "substance_knowledge", source: "化学物质知识库", finding: "亚铁氰化钾中的氰基处于稳定络合结构中，不能简单等同于氰化钾或游离氰化物。", strength: "high", trust_badge: "化学性质解释" },
        { type: "context", source: "生活烹饪场景知识", finding: "亚铁氰化钾需要较高温条件下才可能明显分解，常见科普中提到约 400°C 以上才需要讨论分解风险；普通家庭烹饪通常达不到这种条件。", strength: "medium", trust_badge: "场景风险判断" },
      ]
    : [
        { type: "search_plan", source: "OpenClaw 权威检索任务", finding: `需要优先检索：${authorityQueries.slice(0, 4).join("；")}。`, strength: "pending", trust_badge: "待平台检索" },
        { type: "risk_framework", source: "化学风险判断框架", finding: "化学风险不能只看名称或是否为添加剂，需要同时看具体物质、剂量/摄入量、暴露途径、使用场景和适用人群。", strength: "medium", trust_badge: "通用科学框架" },
        { type: "authority_priority", source: "证据优先级", finding: "正式核查应优先使用国家标准、监管机构、国际风险评估机构、专业协会和系统综述，谨慎使用短视频和营销号说法。", strength: "medium", trust_badge: "证据分级" },
        ...(includesAny(text, ["无糖", "代糖", "阿斯巴甜", "三氯蔗糖", "安赛蜜", "可乐"])
          ? [{ type: "authority_hint", source: "代糖风险评估方向", finding: "代糖问题应检索具体甜味剂名称、每日允许摄入量 ADI、IARC/JECFA/食品安全监管机构评估，以及饮料实际摄入量。不能把“需限量”直接等同于“喝了就致癌”。", strength: "medium", trust_badge: "待权威补证" }]
          : []),
      ];
  return {
    success: true,
    skill: "evidence_search_skill",
    query_summary: parsed.core_claim,
    authority_queries: authorityQueries,
    evidence_bundle: evidenceBundle,
    missing_evidence: evidenceBundle.some((item) => item.strength === "pending") ? ["需要 OpenClaw 联网搜索或权威库补充具体来源。"] : [],
    evidence_level: isSaltCase ? "高" : "中",
    retrieval_note: "本地网页无联网搜索权限；OpenClaw 版可用 authority_queries 调用搜索/法规库/权威媒体库并把结果回填 evidence_bundle。",
  };
}

export async function riskJudge(input = {}) {
  const parsed = input.parsed_result;
  const evidence = input.evidence_result;
  if (!parsed?.success || !evidence?.success) return { success: false, skill: "risk_judge_skill", reason: "缺少谣言拆解结果或证据检索结果。" };
  const isSaltCase = JSON.stringify(parsed).includes("亚铁氰化钾");
  if (isSaltCase) {
    return {
      success: true,
      skill: "risk_judge_skill",
      verdict: "误导性较强",
      risk_level: "正规渠道合格食盐正常食用无需恐慌",
      confidence: "high",
      truth_split: { true_part: "部分食盐确实可能使用亚铁氰化钾作为抗结剂。", false_part: "把它说成剧毒、不能吃，是错误和夸大的。" },
      why_misleading: ["把亚铁氰化钾和氰化钾、游离氰化物混为一谈。", "只强调“添加剂”和“氰”字，没有讨论国家标准、使用范围和限量。", "把高温分解等特殊条件暗示成日常厨房风险。"],
      correct_view: ["亚铁氰化钾在食盐中主要作为抗结剂，用于减少吸潮结块。", "正规食盐中合规使用不等于有毒。", "普通家庭烹饪通常达不到它明显分解所需的高温条件。", "真正更值得关注的是每日盐摄入量。"],
      practical_advice: ["购买正规渠道、有清晰标签的食盐。", "不用因为看到“亚铁氰化钾”就恐慌。", "高血压、肾病等人群更应该关注每日盐摄入量。"],
      claim_judgements: [
        { claim: parsed.sub_claims[0], verdict: "基本正确", reason: "部分食盐可能使用亚铁氰化钾作为抗结剂。" },
        { claim: parsed.sub_claims[1], verdict: "错误推断", reason: "名字里有“氰”不等于它就是剧毒氰化物。" },
        { claim: parsed.sub_claims[2], verdict: "错误/夸大", reason: "正规渠道合格食盐按标准使用时无需因此恐慌。" },
      ],
    };
  }
  return {
    success: true,
    skill: "risk_judge_skill",
    verdict: includesAny(JSON.stringify(parsed), ["无糖", "代糖", "阿斯巴甜", "三氯蔗糖", "安赛蜜", "赤藓糖醇", "可乐"]) ? "表述夸大，需要按具体代糖和摄入量判断" : "需要证据分级，不能直接下绝对结论",
    risk_level: includesAny(JSON.stringify(parsed), ["无糖", "代糖", "可乐"]) ? "偶尔饮用无需恐慌，不建议把无糖饮料当水喝" : "风险取决于具体物质、剂量、暴露场景和权威证据",
    confidence: evidence.missing_evidence?.length ? "medium" : "high",
    truth_split: {
      true_part: includesAny(JSON.stringify(parsed), ["无糖", "代糖", "可乐"]) ? "无糖饮料通常会使用甜味剂，长期大量饮用是否合适需要看具体摄入量和个人情况。" : `原文可能提到了真实存在的物质或产品。`,
      false_part: includesAny(parsed.core_claim, ["致癌", "癌"]) ? "把“可能存在风险/需要限量”直接说成“喝了就致癌”，属于过度推断。" : "只凭名称、添加剂身份或单一截图就断定有毒/致癌，是不科学的。",
    },
    why_misleading: ["没有区分具体物质和物质类别。", "没有说明剂量、摄入频率、暴露途径和适用人群。", "把风险评估中的“需限量/需进一步研究”简化成绝对危险。"],
    correct_view: includesAny(JSON.stringify(parsed), ["无糖", "代糖", "可乐"])
      ? ["代糖不是一个物质，阿斯巴甜、三氯蔗糖、安赛蜜、赤藓糖醇等需要分别查证。", "应关注每日允许摄入量、饮料中实际含量和个人总摄入。", "偶尔喝无糖可乐通常不必恐慌，但它也不应替代白水。"]
      : ["先查具体化学物质是什么，不要只看名字吓不吓人。", "再查国家标准、监管机构或权威机构是否允许使用以及限量。", "最后结合真实使用场景、剂量和人群判断。"],
    practical_advice: includesAny(JSON.stringify(parsed), ["无糖", "代糖", "可乐"])
      ? ["不要把无糖饮料当水喝。", "儿童、孕妇、特殊疾病人群应更谨慎，优先咨询专业意见。", "日常饮品优先选择白水、无糖茶。"]
      : ["先不要把恐慌内容直接转发。", "保留原文、产品名、成分名和出处，再做证据核查。", "购买正规渠道产品，按标签说明使用。"],
    claim_judgements: parsed.sub_claims.map((claim) => ({ claim, verdict: includesAny(JSON.stringify(parsed), ["无糖", "代糖", "可乐"]) ? "过度概括" : "待权威证据补强", reason: includesAny(JSON.stringify(parsed), ["无糖", "代糖", "可乐"]) ? "需要区分具体代糖、摄入量和权威风险评估，不能一句话概括为“致癌”。" : "当前需要继续检索具体标准、权威机构资料和研究证据。" })),
  };
}

function saltShareText() {
  return [
    "大家别太担心这个视频里说的“亚铁氰化钾”。这个提醒健康的出发点可以理解，但把“名字里有氰”和“有毒不能吃”直接画等号，是不科学的。",
    "亚铁氰化钾在食盐里主要是抗结剂，用来减少盐吸潮结块。国家食品安全标准对它的使用范围和限量有规定，正规渠道买到的合格食盐，正常做饭吃不用因为这个恐慌。",
    "它也不等于剧毒的氰化钾。日常厨房烹饪通常达不到它明显分解所需的高温条件。比起担心这个，更重要的是少吃盐、控制钠摄入。",
  ].join("\n\n");
}

export async function scienceReport(input = {}) {
  const parsed = input.parsed_result;
  const evidence = input.evidence_result;
  const judgement = input.judgement_result;
  if (!parsed?.success || !evidence?.success || !judgement?.success) return { success: false, skill: "science_report_skill", reason: "缺少生成报告所需的结构化结果。" };
  const isSaltCase = JSON.stringify(parsed).includes("亚铁氰化钾");
  const allText = JSON.stringify(parsed);
  const isSweetenerCase = includesAny(allText, ["无糖", "代糖", "可乐"]);
  const title = isSaltCase ? "食盐里的亚铁氰化钾，真的不能吃吗？" : isSweetenerCase ? "无糖可乐喝多了真的会致癌吗？" : "这条化学说法靠谱吗？";
  const oneSentence = isSaltCase ? "这条说法属于名称恐吓和脱离剂量的误导，正规食盐中合规使用亚铁氰化钾作为抗结剂，不等于吃进剧毒氰化物。" : `${judgement.verdict}：${judgement.risk_level}。`;
  const familyText = isSaltCase
    ? saltShareText()
    : isSweetenerCase
      ? ["大家先别被“无糖可乐致癌”这种说法吓到。它需要分清楚具体是哪一种代糖、喝了多少、喝多久，以及权威机构怎么评估。", "“有争议/需要限量”不等于“喝了就会致癌”。普通人偶尔喝无糖饮料通常不用恐慌，但也不建议把它当水喝。", "更稳妥的做法是：日常饮品优先白水和无糖茶，少喝甜味饮料；如果是儿童、孕妇或有特殊疾病的人，最好更谨慎一点。"].join("\n\n")
      : "大家先别急着转发。这条说法需要看具体物质、剂量、使用场景和国家标准，不能只因为出现“添加剂”或化学名就判断有毒。";
  return {
    success: true,
    skill: "science_report_skill",
    report_type: "family_group_debunk_report",
    title,
    claim_summary: parsed.core_claim,
    one_sentence_verdict: oneSentence,
    verdict: judgement.verdict,
    risk_level: judgement.risk_level,
    rumor_type: parsed.misleading_patterns,
    evidence_level: evidence.evidence_level,
    truth_split: judgement.truth_split,
    authority_basis: evidence.evidence_bundle.map((item) => ({ source: item.source, finding: item.finding, strength: item.strength, trust_badge: item.trust_badge })),
    why_misleading: judgement.why_misleading,
    science_explanation: judgement.correct_view,
    practical_advice: judgement.practical_advice,
    claim_judgements: judgement.claim_judgements,
    family_share_text: familyText,
    share_sentence: oneSentence,
    feishu_payload: { title, text: familyText, tags: parsed.misleading_patterns },
  };
}

export async function chemMythDebunk(input = {}) {
  const parsed = await rumorParse(input);
  if (!parsed.success) return parsed;
  const evidence = await evidenceSearch({ parsed_result: parsed });
  const judgement = await riskJudge({ parsed_result: parsed, evidence_result: evidence });
  const report = await scienceReport({ parsed_result: parsed, evidence_result: evidence, judgement_result: judgement });
  return {
    ...report,
    skill: "chem_myth_debunk_pipeline",
    parsed,
    evidence,
    judgement,
  };
}

export async function run(input = {}) {
  const action = input.action || input.task || "ingredient_check";
  if (action === "ingredient_extract") return ingredientExtract(input);
  if (action === "ingredient_analyze") return ingredientAnalyze(input);
  if (action === "report_generate") return reportGenerate(input);
  if (action === "rumor_parse") return rumorParse(input);
  if (action === "evidence_search") return evidenceSearch(input);
  if (action === "risk_judge") return riskJudge(input);
  if (action === "science_report") return scienceReport(input);
  if (action === "chem_myth_debunk") return chemMythDebunk(input);
  if (action === "ingredient_check") {
    const extraction = await ingredientExtract(input);
    if (!extraction.success) return extraction;
    const analysis = await ingredientAnalyze(extraction);
    const report = await reportGenerate({ extraction_result: extraction, analysis_result: analysis });
    return { success: true, skill: "chemcat_pipeline", extraction, analysis, report };
  }
  return {
    success: false,
    reason: `Unknown ChemCat action: ${action}`,
    supported_actions: ["ingredient_check", "ingredient_extract", "ingredient_analyze", "report_generate", "rumor_parse", "evidence_search", "risk_judge", "science_report", "chem_myth_debunk"],
  };
}
