import type { CampaignProgress } from "./campaign";

/** Preserve data the current course cannot display when automatically saving. */
export function preserveLegacyCampaign(raw: string | null, progress: CampaignProgress, knownIds: Set<string>, maxDraftLength: number): unknown {
  if (raw === null) return progress;
  let old: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    old = parsed as Record<string, unknown>;
  } catch { throw new Error("原关卡存档无法解析，已阻止自动覆盖；请先导出原存档。"); }
  if (old.version !== 1 || !Array.isArray(old.completedLevelIds) || !old.drafts || typeof old.drafts !== "object" || Array.isArray(old.drafts)) {
    throw new Error("原关卡存档格式未知，已阻止自动覆盖；请先导出原存档。");
  }
  const drafts: Record<string, unknown> = { ...progress.drafts };
  for (const [id, draft] of Object.entries(old.drafts)) {
    if (!knownIds.has(id) || typeof draft !== "string" || draft.length > maxDraftLength) {
      if (Object.hasOwn(drafts, id)) throw new Error("原关卡草稿无法安全合并，已阻止自动覆盖；请先导出原存档。");
      Object.defineProperty(drafts, id, { value: draft, enumerable: true, writable: true, configurable: true });
    }
  }
  const completedLevelIds: unknown[] = [...progress.completedLevelIds];
  for (const id of old.completedLevelIds) if ((typeof id !== "string" || !knownIds.has(id)) && !completedLevelIds.includes(id)) completedLevelIds.push(id);
  return { ...old, ...progress, completedLevelIds, drafts };
}
