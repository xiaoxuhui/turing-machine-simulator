import { expect, it } from "vitest";
import { examples } from "../src/examples";
import { exampleVariant, literalArithmeticExample, migrateLiteralArithmetic } from "../src/example-variants";
import { inputToTape, parseTransitions, resolveInitialState, TuringMachine } from "../src/core";
import { legacyArithmeticRules, shortArithmeticSymbols } from "../src/arithmetic-symbols";
import { formatTransitionSymbols } from "../src/rule-format";

const split = (s: string) => s.split(",").filter(Boolean);
it("replaces Chinese names only in unchanged built-in drafts and preserves Chinese comments", () => {
  const original = examples.binaryAdd, parsed = parseTransitions(original.rules);
  const old = { ...original, specialSymbols: false, rules: "# 我的笔记\n" + shortArithmeticSymbols(parsed.transitions, original.input, original.ruleGuide, true).rules.map(r => formatTransitionSymbols(r, false)).join("\n") };
  expect(old.rules).toContain("原点");
  const updated = migrateLiteralArithmetic(old, Object.values(examples));
  expect(updated.rules).toContain("# 我的笔记");
  const program = updated.rules.split("\n").filter(line => !line.trimStart().startsWith("#")).join("\n");
  expect(program).not.toMatch(/\p{Script=Han}/u); expect(program).toContain("origin"); expect(program).toContain("sum0");
  const custom = { ...old, rules: old.rules + "\n自己的状态,1->H,1,N" };
  expect(migrateLiteralArithmetic(custom, Object.values(examples))).toBe(custom);
});
it("upgrades an unchanged saved letter-coded binary example to actual purpose names", () => {
  const original = examples.binaryAdd;
  const parsed = parseTransitions(original.rules);
  const old = { ...original, specialSymbols: false, rules: legacyArithmeticRules(parsed.transitions, original.input).map(r => formatTransitionSymbols(r, false)).join("\n") };
  const updated = migrateLiteralArithmetic(old, Object.values(examples));
  expect(updated.rules).toContain("origin"); expect(updated.rules).toContain("left0"); expect(updated.rules).toContain("right1"); expect(updated.rules).toContain("out0");
  expect(updated.input).toBe(old.input);
  expect(migrateLiteralArithmetic(updated, Object.values(examples))).toBe(updated);
});
it("repairs saved built-in multiplication in literal mode while preserving input, comments and custom rules", () => {
  const saved = { ...examples.unaryMultiply, specialSymbols: false, input: "1111*111", rules: "# 自己的笔记\n" + examples.unaryMultiply.rules };
  const repaired = migrateLiteralArithmetic(saved, Object.values(examples));
  expect(repaired.input).toBe(saved.input); expect(repaired.rules).toContain("# 自己的笔记");
  expect(repaired.rules).not.toContain(",**->");
  expect(migrateLiteralArithmetic(repaired, Object.values(examples))).toBe(repaired);
  const custom = { ...saved, rules: saved.rules + "\ncustom,1->H,1,N" };
  expect(migrateLiteralArithmetic(custom, Object.values(examples))).toBe(custom);
});
it.each(["descriptive", "numeric"] as const)("multiplies 0–6 with the default expanded %s source and special symbols off", names => {
  const project = literalArithmeticExample(exampleVariant(examples.unaryMultiply, names, "flat"));
  expect(project.specialSymbols).toBe(false);
  expect(project.rules).not.toContain(",**->");
  const options = { specialSymbols: project.specialSymbols, haltStates: split(project.haltStates), acceptStates: split(project.acceptStates), rejectStates: split(project.rejectStates) };
  const parsed = parseTransitions(project.rules, options); expect(parsed.errors).toEqual([]);
  for (let a = 0; a <= 6; a++) for (let b = 0; b <= 6; b++) {
    const input = "1".repeat(a) + "*" + "1".repeat(b);
    const machine = new TuringMachine({ ...options, initialState: resolveInitialState(parsed, project.initialState), blankSymbol: project.blankSymbol, transitions: parsed.transitions }, inputToTape(input, project.blankSymbol, false));
    let reason;
    for (let n = 0; n < 100_000; n++) { const result = machine.step(); if (result.stopped) { reason = result.reason; break; } }
    expect(reason, `${a}*${b}`).toBe("halt");
    expect(machine.tape.entries().map(([, s]) => s).join(""), `${a}*${b}`).toBe("1".repeat(a * b));
  }
});
it.each(Object.entries(examples).filter(([, p]) => p.category === "一进制运算" || p.category === "二进制运算"))("preserves arithmetic transitions when changing %s to literal source", (_id, original) => {
  const project = literalArithmeticExample(exampleVariant(original, "descriptive", "flat"));
  const config = { haltStates: split(original.haltStates), acceptStates: split(original.acceptStates), rejectStates: split(original.rejectStates) };
  const before = parseTransitions(original.rules, { ...config, specialSymbols: original.specialSymbols }).transitions;
  const after = parseTransitions(project.rules, { ...config, specialSymbols: false }).transitions;
  expect(after).toHaveLength(before.length);
  const aliases = new Map<string, string>(), used = new Map<string, string>();
  after.forEach((rule, i) => {
    expect([rule.fromState, rule.toState, rule.direction]).toEqual([before[i].fromState, before[i].toState, before[i].direction]);
    for (const field of ["readSymbol", "writeSymbol"] as const) {
      const old = before[i][field], next = rule[field];
      if (aliases.has(old)) expect(next).toBe(aliases.get(old));
      if (used.has(next)) expect(old).toBe(used.get(next));
      aliases.set(old, next); used.set(next, old);
      if (old.includes("#(")) { expect(next).toMatch(/^[A-Za-z0-9_]+$/); expect(next).not.toContain("#("); } else expect(next).toBe(old);
    }
  });
});
it("checks the entire binary addition process, including every head move and intermediate tape", () => {
  const original = examples.binaryAdd, project = literalArithmeticExample(exampleVariant(original, "descriptive", "flat"));
  const config = { haltStates: split(original.haltStates), acceptStates: split(original.acceptStates), rejectStates: split(original.rejectStates) };
  const before = parseTransitions(original.rules, config).transitions, after = parseTransitions(project.rules, { ...config, specialSymbols: false }).transitions;
  const inverse = new Map<string, string>();
  after.forEach((rule, i) => { inverse.set(rule.readSymbol, before[i].readSymbol); inverse.set(rule.writeSymbol, before[i].writeSymbol); });
  const make = (transitions: typeof before) => new TuringMachine({ ...config, initialState: original.initialState, blankSymbol: original.blankSymbol, transitions }, inputToTape(original.input, original.blankSymbol));
  const a = make(before), b = make(after);
  let steps = 0;
  while (steps < 2000) {
    expect(b.headPosition).toBe(a.headPosition); expect(b.currentState).toBe(a.currentState);
    const entries = b.tape.entries(); expect(entries.every(([, s]) => !s.includes("#(") && !/^[A-Za-z]$/.test(s))).toBe(true);
    expect(entries.map(([p, s]) => [p, inverse.get(s) ?? s])).toEqual(a.tape.entries());
    const x = a.step(), y = b.step(); expect(y.stopped).toBe(x.stopped); expect(y.reason).toBe(x.reason);
    steps++;
    if (x.stopped) break;
  }
  expect(steps).toBe(869); expect(b.tape.entries().map(([, s]) => s).join("")).toBe("1000");
});
