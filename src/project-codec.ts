import { parseTransitions, resolveInitialState, TuringMachine } from "./core";
import type { ExampleProject } from "./examples";
import { queueArchive } from "./local-archive";

export interface ProjectData extends ExampleProject {
  format: "turing-machine-simulator";
  version: 1;
  maxSteps: number | null;
  speed: number;
}

const textFields = [
  "name",
  "description",
  "input",
  "blankSymbol",
  "initialState",
  "acceptStates",
  "rejectStates",
  "haltStates",
  "rules",
] as const;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateProjectData(value: unknown): ProjectData {
  if (!isObject(value)) throw new Error("项目内容必须是 JSON 对象");
  if (value.format !== "turing-machine-simulator") throw new Error("不是图灵机实验台项目");
  if (value.version !== 1) throw new Error("仅支持项目格式版本 1");

  for (const field of textFields) {
    if (typeof value[field] !== "string") throw new Error(`字段 ${field} 必须是文本`);
  }
  if (value.maxSteps !== null && (!Number.isSafeInteger(value.maxSteps) || (value.maxSteps as number) < 1 || (value.maxSteps as number) > 1_000_000)) {
    throw new Error("最大步数必须是 1–1000000 的整数，或设为 Max");
  }
  if (!Number.isFinite(value.speed) || (value.speed as number) < 1 || (value.speed as number) > 1000) {
    throw new Error("目标速度必须在 1–1000 步/秒之间");
  }

  const project = value as unknown as ProjectData;
  if (project.specialSymbols !== undefined && typeof project.specialSymbols !== "boolean") throw new Error("特殊字符开关必须为布尔值");
  if (Array.from(project.blankSymbol).length !== 1) throw new Error("空白符必须是一个字符");
  const terminalStates = { specialSymbols: project.specialSymbols, acceptStates: splitStates(project.acceptStates), rejectStates: splitStates(project.rejectStates), haltStates: splitStates(project.haltStates) };
  const parsed = parseTransitions(project.rules, terminalStates);
  if (parsed.errors.length) throw new Error(parsed.errors.slice(0, 4).join("；"));
  const initialState = resolveInitialState(parsed, project.initialState);
  if (!initialState) throw new Error("初始状态不能为空");
  new TuringMachine({
    blankSymbol: project.blankSymbol,
    initialState,
    ...terminalStates,
    transitions: parsed.transitions,
  }, []);
  return { ...project };
}

export function parseProjectJson(source: string): ProjectData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new Error("项目文件不是有效的 JSON");
  }
  return validateProjectData(parsed);
}

export function saveProject(storage: Pick<Storage, "setItem">, key: string, project: ProjectData): string | null {
  queueArchive({ kind: "project", title: project.name || "实验台项目", content: JSON.stringify(project) });
  try {
    storage.setItem(key, JSON.stringify(project));
    return null;
  } catch {
    return "无法保存到浏览器本地存储；当前页面仍可继续使用";
  }
}

export function loadProject(storage: Pick<Storage, "getItem">, key: string): ProjectData | null {
  try {
    const source = storage.getItem(key);
    return source === null ? null : parseProjectJson(source);
  } catch {
    return null;
  }
}

function splitStates(raw: string): string[] {
  return raw.split(",").map((item) => item.trim()).filter(Boolean);
}
