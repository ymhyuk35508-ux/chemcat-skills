# ChemCat OpenClaw Skill

这是 ChemCat 的 OpenClaw Skill 包。你可以把整个 `openclaw/chemcat` 文件夹上传到 OpenClaw，或放进平台要求的 skills 目录。

## 能力

- 成分表提取
- 成分安全/功能分析
- 专业报告 JSON 与摘要生成
- 生活化学谣言拆解：关键信息提取、证据检索、科学判断、家族群科普报告生成

## 本地测试

```bash
npm test
```

或：

```bash
echo "{\"action\":\"ingredient_check\",\"input_type\":\"text\",\"raw_text\":\"全成分：水、甘油、烟酰胺、苯氧乙醇、香精\"}" | node scripts/chemcat.mjs
```

化学辟谣：

```bash
echo "{\"action\":\"chem_myth_debunk\",\"text\":\"短视频说：请检查你家厨房里的盐，千万别含亚铁氰化钾。很多人都不知道自己吃的盐里面有添加剂，名字里还有“氰”，听起来很危险，含这种成分的盐最好不要吃。\",\"source_hint\":\"family_group\"}" | node scripts/chemcat.mjs
```

## 部署说明

当前图片识别为 demo 占位结果。接入 OpenClaw 云端后，应在 `ingredientExtract()` 的 `input_type: "image"` 分支中替换为平台提供的多模态视觉模型调用。

辟谣链路当前使用内置示例证据库，已保留 `rumor_parse`、`evidence_search`、`risk_judge`、`science_report` 四个独立 action，后续可分别接入 OpenClaw 联网检索、法规库、权威媒体库和飞书机器人。
