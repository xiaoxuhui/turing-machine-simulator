import { expect, it } from "vitest";
import { inputToTape, parseTransitions, resolveInitialState, TuringMachine } from "../src/core";
import { decodeRuleSymbol, formatTransitionSymbols, translateSymbolNotation } from "../src/rule-format";
import { splitInputSymbols, visibleTapeSymbolWithMode } from "../src/symbol-annotations";
import { loadEditorDraft, saveEditorDraft } from "../src/editor-draft";
import { machineProjectKey } from "../src/project-state";
import { collectProjectSymbols, renameProjectSymbol } from "../src/project-symbols";

it.each(["//", "\\\\", "\\s", "**", "***", "'", '"', "x#(tag)"])("keeps %s literal when the switch is off", symbol => {
  expect(decodeRuleSymbol(symbol, false)).toBe(symbol);
  const parsed = parseTransitions(`q,${symbol}->H,${symbol},N`, { specialSymbols: false });
  expect(parsed.errors).toEqual([]);
  expect(parsed.transitions[0]).toMatchObject({ readSymbol: symbol, writeSymbol: symbol });
  expect(parseTransitions(formatTransitionSymbols(parsed.transitions[0], false), { specialSymbols: false }).transitions).toEqual(parsed.transitions);
  expect(visibleTapeSymbolWithMode(symbol, false)).toBe(symbol);
});
it("keeps the original escape and hidden-label behavior enabled by default", () => {
  expect(decodeRuleSymbol("**")).toBe("*"); expect(decodeRuleSymbol("//")).toBe("/");
  expect(decodeRuleSymbol("\\s")).toBe(" "); expect(visibleTapeSymbolWithMode("x#(tag)")).toBe("x");
  expect(splitInputSymbols("x#(tag)")).toEqual(["x#(tag)"]);
  expect(splitInputSymbols("x#(tag)", false)).toEqual([..."x#(tag)"]);
});
it("distinguishes literal stars from omitted reads and keeps N/L/R as directions", () => {
  const parsed = parseTransitions("q,*->H,*,N\na->H", { specialSymbols: false });
  expect(parsed.transitions[0]).toMatchObject({ readSymbol: "*", writeSymbol: "*", direction: "N" });
  expect(parsed.transitions[1]).toMatchObject({ readSymbol: "", writeSymbol: "" });
});
it("does not treat literal star reads or state names as arbitrary matches", () => {
  for (const [rules, initial, input] of [["q,*->H,1,N", "q", "A"], ["q,**->H,1,N", "q", "*"], ["*,A->H,1,N", "q", "A"]]) {
    const parsed = parseTransitions(rules, { specialSymbols: false });
    const machine = new TuringMachine({ initialState: initial, blankSymbol: "_", haltStates: ["H"], acceptStates: [], rejectStates: [], transitions: parsed.transitions }, inputToTape(input, "_", false));
    expect(machine.step().reason).toBe("missing-transition");
    expect(machine.tape.read(0)).toBe(input);
  }
  const parsed = parseTransitions(",A->H,1,N", { specialSymbols: false });
  expect(formatTransitionSymbols(parsed.transitions[0], false)).toBe(",A->H,1,N");
});
it("uses the switch in the name translation tool and preserves every typed star", () => {
  const source = "**\n*\n***\n//\n\\s\nx#(tag)";
  expect(translateSymbolNotation(source, false)).toBe(source);
  expect(translateSymbolNotation(source, true)).toBe("*\n*\n**\n/\n \nx");
});
it("runs a function with literal symbols and keeps its compiled source consistent", () => {
  const parsed = parseTransitions("f(q,end):\n    q,*->end,/,R\nf->H", { specialSymbols: false });
  expect(parsed.errors).toEqual([]);
  const machine = new TuringMachine({ blankSymbol: "_", initialState: resolveInitialState(parsed, ""), haltStates: ["H"], acceptStates: [], rejectStates: [], transitions: parsed.transitions }, inputToTape("*", "_", false));
  expect(machine.step().reason).toBe("halt"); expect(machine.tape.read(0)).toBe("/");
});
it("saves the switch with unfinished drafts and marks a changed mode as a new definition", () => {
  const project = { input: "*", blankSymbol: "_", initialState: "q", haltStates: "H", acceptStates: "", rejectStates: "", rules: "q,*->", specialSymbols: false };
  let content = "";
  saveEditorDraft({ setItem: (_, value) => { content = value; } }, project);
  expect(loadEditorDraft({ getItem: () => content })).toEqual(project);
  expect(machineProjectKey(project)).not.toBe(machineProjectKey({ ...project, specialSymbols: true }));
});
it("renames literal symbols without silently turning them into escape sequences", () => {
  const project = { input: "*", blankSymbol: "_", rules: "q,*->H,*,N", specialSymbols: false };
  const parsed = parseTransitions(project.rules, project);
  expect(collectProjectSymbols(project, parsed).find(s => s.value === "*")?.input).toBe(true);
  const renamed = renameProjectSymbol(project, parsed, "*", "/");
  expect(renamed.rules).toBe("q,/->H,/,N"); expect(renamed.input).toBe("/"); expect(renamed.specialSymbols).toBe(false);
});
