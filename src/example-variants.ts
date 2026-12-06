import { parseTransitions, resolveInitialState } from "./core";
import { exampleSource } from "./example-source";
import type { ExampleProject } from "./examples";
import { extractSharedFunctions } from "./shared-functions";
import { functionHeader, functionParameterType, parseFunctionParameters } from "./function-parameters";
import { protectSymbolAnnotations } from "./symbol-annotations";
import { expandImplicitRead, formatTransitionSymbols } from "./rule-format";
import type { MachineProjectFields } from "./project-state";
import { legacyArithmeticRules, shortArithmeticSymbols } from "./arithmetic-symbols";

export type ExampleNames = "descriptive" | "numeric";
export type ExampleStructure = "original" | "flat" | "functions";
const split = (value: string) => value.split(",").map(item => item.trim()).filter(Boolean);

function numericStates(project: ExampleProject): ExampleProject {
  const terminal = new Set([...split(project.haltStates), ...split(project.acceptStates), ...split(project.rejectStates)]);
  const functions = new Map<string, Set<string>>();
  const source = exampleSource(project, "commented", false);
  for (const line of source.split("\n")) {
    const match = functionHeader(line.trim());
    if (!match) continue;
    const parameters = parseFunctionParameters(match.fields.slice(2)).parameters;
    functions.set(match.name, new Set(parameters.filter(item => item.type !== "symbol").map(item => item.alias)));
  }
  const names = new Map<string, string>();
  const sections = new Map<string, string>();
  const counters = new Map<string, number>();
  const reserved = new Set(terminal);
  for (const section of Object.values(project.numericStateSections ?? {})) reserved.add(section);
  // Reserve every ancestor so a state or a generated section cannot take an existing section's number.
  for (const value of reserved) {
    const dot = value.lastIndexOf(".");
    if (dot >= 0) reserved.add(value.slice(0, dot));
  }
  const allocate = (parent: string) => {
    let index = counters.get(parent) ?? 1;
    const prefix = parent ? parent + "." : "";
    while (reserved.has(prefix + index)) index++;
    counters.set(parent, index + 1);
    return prefix + index;
  };
  const phase = (state: string): string | undefined => {
    const declared = project.numericStateSections;
    if (!declared) return undefined;
    for (let key = state; key; key = key.includes(".") ? key.slice(0, key.lastIndexOf(".")) : "") {
      if (Object.hasOwn(declared, key)) return declared[key];
    }
  };
  const local = (state: string): string => {
    if (terminal.has(state)) return state;
    if (!names.has(state)) {
      const pieces = state.split(".");
      const leaf = pieces.pop();
      let path = phase(state) ?? "";
      if (!path) {
        let original = "";
        for (const piece of pieces) {
          original += piece + ".";
          if (!sections.has(original)) sections.set(original, allocate(path));
          path = sections.get(original)!;
        }
      }
      names.set(state, leaf === "*" && path ? path + ".*" : allocate(path));
    }
    return names.get(state)!;
  };
  const rename = (state: string, owner?: string): string => {
    state = state.trim();
    if (terminal.has(state) || functions.has(state) || (owner && functions.get(owner)?.has(state))) return state;
    const dot = state.indexOf(".");
    if (dot >= 0 && (functions.has(state.slice(0, dot)) || (owner && functions.get(owner)?.has(state.slice(0, dot))))) return state.slice(0, dot + 1) + local(state.slice(dot + 1));
    return local(state);
  };
  let owner: string | undefined;
  const lines = source.split("\n").map(line => {
    const text = line.trim();
    if (!text || text.startsWith("#")) return line;
    const indent = line.slice(0, line.length - line.trimStart().length);
    const definition = functionHeader(text);
    if (definition) {
      owner = definition.name;
      const params = definition.fields.map(value => value.trim());
      const converted = params.slice(0, 2).map(value => rename(value, owner));
      for (let index = 2; index < params.length; index++) {
        const field = params[index], typeName = params[index + 1];
        const type = functionParameterType(typeName ?? "");
        const [parameter] = parseFunctionParameters(type ? [field, typeName] : [field]).parameters;
        if (parameter && (parameter.type === "state" || (parameter.type === "auto" && !functions.has(parameter.value)))) converted.push(`${parameter.alias}=${rename(parameter.value)}`);
        else converted.push(field);
        if (type) { converted.push(typeName); index++; }
      }
      return `${owner}(${converted.join(",")}):`;
    }
    if (!indent) owner = undefined;
    const named = text.match(/^([^,():\s]+)\s*:\s*([^,():\s]+)\s*->\s*([^,():\s]+)$/u);
    if (named) return `${rename(named[1])}: ${named[2]} -> ${rename(named[3])}`;
    const exported = text.match(/^(ret|pub|返回状态|导出状态)(?:\s+|:\s*)(.*)$/u);
    if (exported) return indent + exported[1] + " " + exported[2].split(",").map(value => rename(value, owner)).join(",");
    const { text: protectedText, restore } = protectSymbolAnnotations(text);
    const normalized = expandImplicitRead(protectedText);
    const rule = normalized.match(/^([^,]*),([^,]*?)->([^,]+)(,.*)?$/);
    if (!rule) return line;
    const [, from, read, to, fields = ""] = rule;
    const state = !from.trim() || from.trim() === "*" ? from : rename(restore(from), owner);
    return restore(`${indent}${state}${normalized === protectedText ? `,${read}` : ""}->${rename(restore(to), owner)}${fields}`);
  });
  const initialState = project.initialState ? rename(project.initialState) : "";
  const mapping = [...names].slice(0, 40).map(([from, to]) => `# 状态 ${from} → ${to}`);
  const lambdaSource = project.lambdaSource ? { ...project.lambdaSource, betaState: rename(project.lambdaSource.betaState ?? "lambda.beta") } : undefined;
  const ruleGuide = project.ruleGuide ? { symbols: { ...project.ruleGuide.symbols }, rules: Object.fromEntries(Object.entries(project.ruleGuide.rules).map(([key, explanation]) => {
    const fields = JSON.parse(key) as string[];
    if (fields[0]) fields[0] = rename(fields[0]);
    fields[2] = rename(fields[2]);
    return [JSON.stringify(fields), explanation];
  })) } : undefined;
  return { ...project, initialState, lambdaSource, rules: [...mapping, ...lines].join("\n"), ruleGuide };
}

export function exampleVariant(project: ExampleProject, names: ExampleNames, structure: ExampleStructure): ExampleProject {
  let variant = project;
  if (structure === "functions") variant = project.sharedRules ? {
    ...project,
    rules: project.sharedRules(),
    description: project.description + " 公共函数版复用寄存器加一、减一后的整理和左右扫描。",
  } : extractSharedFunctions(project);
  if (structure === "flat") {
    const parsed = parseTransitions(project.rules, { specialSymbols: project.specialSymbols, haltStates: split(project.haltStates), acceptStates: split(project.acceptStates), rejectStates: split(project.rejectStates) });
    if (parsed.errors.length) throw new Error(parsed.errors[0]);
    const initialState = resolveInitialState(parsed, project.initialState);
    const rules = parsed.hasFunctions
      ? parsed.transitions.map(rule => formatTransitionSymbols(rule, project.specialSymbols)).join("\n")
      : exampleSource(project, "commented", false);
    variant = { ...project, initialState, rules };
  }
  if (names === "numeric") variant = numericStates(variant);
  return variant;
}

/** Built-in arithmetic uses literal operators when loaded as expanded rules.
 * Decode the existing notation once, then serialize under the matching mode;
 * simply switching the parser would change ** from one star into two stars. */
export function literalArithmeticExample(project: ExampleProject): ExampleProject {
  if (project.category !== "一进制运算" && project.category !== "二进制运算") return project;
  const parsed = parseTransitions(project.rules, { specialSymbols: project.specialSymbols, haltStates: split(project.haltStates), acceptStates: split(project.acceptStates), rejectStates: split(project.rejectStates) });
  if (parsed.errors.length) throw new Error(parsed.errors[0]);
  const short = shortArithmeticSymbols(parsed.transitions, project.input, project.ruleGuide);
  const legend = [...short.aliases].map(([from, to]) => `# 工作符号 ${to} = ${from}`);
  return { ...project, specialSymbols: false, initialState: resolveInitialState(parsed, project.initialState),
    ruleGuide: short.ruleGuide, rules: [...legend, ...short.rules.map(rule => formatTransitionSymbols(rule, false))].join("\n") };
}

/** Repair only an unchanged built-in template saved with the old escape
 * notation and the literal parser. User-edited rules are left as written. */
export function migrateLiteralArithmetic<T extends MachineProjectFields>(project: T, candidates: Iterable<ExampleProject>): T {
  if (project.specialSymbols !== false) return project;
  const key = (source: string) => source.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith("#")).map(line => line.replace(/\s*->\s*/g, "->").replace(/\s*,\s*/g, ",")).join("\n");
  const current = key(project.rules);
  for (const candidate of candidates) {
    if (candidate.category !== "一进制运算" && candidate.category !== "二进制运算") continue;
    if (candidate.blankSymbol !== project.blankSymbol || candidate.haltStates !== project.haltStates || candidate.acceptStates !== project.acceptStates || candidate.rejectStates !== project.rejectStates) continue;
    for (const names of ["descriptive", "numeric"] as const) {
      const variant = exampleVariant(candidate, names, "flat");
      if (variant.initialState !== project.initialState) continue;
      const original = parseTransitions(variant.rules, { specialSymbols: variant.specialSymbols, haltStates: split(variant.haltStates), acceptStates: split(variant.acceptStates), rejectStates: split(variant.rejectStates) });
      const previousLiteral = original.transitions.map(rule => formatTransitionSymbols(rule, false)).join("\n");
      const previousLetters = legacyArithmeticRules(original.transitions, candidate.input).map(rule => formatTransitionSymbols(rule, false)).join("\n");
      const previousChinese = shortArithmeticSymbols(original.transitions, candidate.input, variant.ruleGuide, true).rules.map(rule => formatTransitionSymbols(rule, false)).join("\n");
      if (key(variant.rules) !== current && key(previousLiteral) !== current && key(previousLetters) !== current && key(previousChinese) !== current) continue;
      const literal = literalArithmeticExample(variant);
      if (key(literal.rules) === current) return project;
      const comments = project.rules.split(/\r?\n/).filter(line => line.trimStart().startsWith("#"));
      return { ...project, rules: [...comments, literal.rules].join("\n"), ruleGuide: literal.ruleGuide };
    }
  }
  return project;
}
