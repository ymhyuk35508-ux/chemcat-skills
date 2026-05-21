import { run } from "../src/index.mjs";

const ingredientResult = await run({
  action: "ingredient_check",
  input_type: "text",
  raw_text: "全成分：水、甘油、烟酰胺、苯氧乙醇、香精、视黄醇",
  product_domain_hint: "skincare",
});

const mythResult = await run({
  action: "chem_myth_debunk",
  text: "短视频说：请检查你家厨房里的盐，千万别含亚铁氰化钾。很多人都不知道自己吃的盐里面有添加剂，名字里还有“氰”，听起来很危险，含这种成分的盐最好不要吃。",
  source_hint: "family_group",
});

console.log(
  JSON.stringify(
    {
      ingredient_check: {
        success: ingredientResult.success,
        extracted: ingredientResult.extraction?.ingredients?.length,
        coverage: ingredientResult.analysis?.summary?.knowledge_base_coverage,
        summary: ingredientResult.report?.summary_text,
      },
      myth_debunk: {
        success: mythResult.success,
        verdict: mythResult.verdict,
        evidence_level: mythResult.evidence_level,
        share_sentence: mythResult.share_sentence,
      },
    },
    null,
    2,
  ),
);
