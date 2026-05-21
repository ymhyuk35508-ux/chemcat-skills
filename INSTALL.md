# ChemCat OpenClaw 安装说明

## 包内容

本目录是一个完整的 OpenClaw Skill 包，仓库根目录应包含：

- `SKILL.md`
- `README.md`
- `package.json`
- `src/index.mjs`
- `scripts/chemcat.mjs`
- `scripts/test.mjs`
- `data/knowledge_base.js`

## 两个核心功能

### 1. 成分核查

推荐 action：

```json
{
  "action": "ingredient_check",
  "input_type": "text",
  "raw_text": "全成分：水、甘油、烟酰胺、苯氧乙醇、香精",
  "product_domain_hint": "skincare"
}
```

也可以分别调用：

- `ingredient_extract`
- `ingredient_analyze`
- `report_generate`

### 2. 化学辟谣

推荐 action：

```json
{
  "action": "chem_myth_debunk",
  "text": "短视频说：请检查你家厨房里的盐，千万别含亚铁氰化钾。很多人都不知道自己吃的盐里面有添加剂，名字里还有“氰”，听起来很危险，含这种成分的盐最好不要吃。",
  "source_hint": "family_group"
}
```

也可以分别调用：

- `rumor_parse`
- `evidence_search`
- `risk_judge`
- `science_report`

## 本地测试

```bash
npm test
```

或：

```bash
node scripts/chemcat.mjs
```

然后通过 stdin 输入 JSON。

## 后续接入点

- 图片成分识别：替换 `ingredientExtract()` 中 `input_type: "image"` 分支为 OpenClaw 多模态视觉模型调用。
- 权威证据检索：`evidenceSearch()` 已输出 `authority_queries`，可接 OpenClaw 联网搜索、法规库、权威媒体库。
- 飞书机器人：优先使用 `science_report` 或 `chem_myth_debunk` 返回的 `feishu_payload.text` / `family_share_text`。
