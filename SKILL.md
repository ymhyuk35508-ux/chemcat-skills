---
name: chemcat
description: ChemCat 是一个护肤品/日化品成分表识别、成分安全分析、专业报告生成和生活化学辟谣 Skill。适合处理用户上传的成分表图片、成分表文本、食品添加剂/日化安全/“科技与狠活”等化学科普问题。
---

# ChemCat Skill

ChemCat 提供成分核查与化学辟谣能力：

1. `ingredient_extract`：从图片或文本中只提取“成分/全成分/Ingredients”区域，输出结构化成分列表。
2. `ingredient_analyze`：查询本地高频护肤品/日化品知识库，输出绿黄红安全等级、功能分类、注意人群和依据来源。
3. `report_generate`：把成分分析结果整理为专业报告 JSON 和飞书摘要。
4. `rumor_parse`：从家族群/短视频谣言中提取核心 Claim、化学实体、场景和误导话术。
5. `evidence_search`：检索/整理法规标准、物质知识和权威解释，输出证据包。
6. `risk_judge`：基于物质、剂量、暴露途径、使用场景和标准进行科学判断。
7. `science_report`：生成适合家族群转发的科普文案和专业依据报告。
8. `chem_myth_debunk`：一键运行完整辟谣链路。

## 使用原则

- 成分表图片应优先调用 `ingredient_check` 管线。
- 只分析成分表，不要把品牌名、宣传语、使用方法、厂家信息当成成分。
- 对图片输入，当前包内保留多模态视觉模型 prompt 和 demo 占位结果；部署到 OpenClaw 后应替换为平台视觉模型调用。
- 未命中知识库的成分默认标为 `yellow`，并提示需要进一步查证。
- 不输出医学诊断，不承诺绝对安全或绝对有害。

## 本地命令调用

在本 Skill 目录下执行：

```bash
node scripts/chemcat.mjs
```

通过 stdin 传入 JSON，例如：

```json
{
  "action": "ingredient_check",
  "input_type": "text",
  "raw_text": "全成分：水、甘油、烟酰胺、苯氧乙醇、香精",
  "product_domain_hint": "skincare"
}
```

化学辟谣：

```json
{
  "action": "chem_myth_debunk",
  "text": "短视频说：请检查你家厨房里的盐，千万别含亚铁氰化钾。很多人都不知道自己吃的盐里面有添加剂，名字里还有“氰”，听起来很危险，含这种成分的盐最好不要吃。",
  "source_hint": "family_group"
}
```

## 推荐 OpenClaw 调用动作

- `ingredient_check`
- `ingredient_extract`
- `ingredient_analyze`
- `report_generate`
- `rumor_parse`
- `evidence_search`
- `risk_judge`
- `science_report`
- `chem_myth_debunk`

## 图片识别多模态 Prompt

当接入 OpenClaw 视觉模型时，请使用 `src/index.mjs` 中的 `multimodalPrompt` 约束模型：

- 只识别“成分/全成分/Ingredients”区域。
- 不提取品牌名、产品名、宣传语、使用方法、厂家信息、注意事项、条形码或净含量。
- 换行成分必须合并。
- 不补全看不清的成分。
- 只输出合法 JSON。
