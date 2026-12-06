import { expect, it } from "vitest";
import { examples } from "../src/examples";
import { literalArithmeticExample, exampleVariant } from "../src/example-variants";
import { additionRounds, processFrame, processMilestones, stackIdentity, startProcess } from "../src/process-lesson";
import { buildRuleLessons } from "../src/rule-lessons";
import { ruleGuideKey } from "../src/rule-guide";

it("explains the exact 869-step binary addition program, symbols, and carry writes", () => {
  const project = literalArithmeticExample(exampleVariant(examples.binaryAdd, "descriptive", "flat"));
  const { trace, advance } = startProcess(project);
  while (!trace.complete && trace.records.length < 2000) advance();
  expect(trace.records).toHaveLength(869); expect(trace.reason).toBe("halt");
  expect(processFrame(trace, 869).cells).toEqual([[0, "1"], [1, "0"], [2, "0"], [3, "0"]]);
  const frame12 = processFrame(trace, 12);
  expect(frame12.head).toBe(-2); expect(frame12.state).toBe("B.i.b");
  const value = frame12.cells.find(([p]) => p === -2)![1];
  expect(value).toBe("raw1");
  expect(stackIdentity(value, project)).toMatchObject({ stack: "raw", value: "1" });
  const rounds = additionRounds(trace, project);
  expect(rounds.map(r => [r.left, r.right, r.incoming, r.bit, r.outgoing])).toEqual([[1, 1, 0, "0", 1], [0, 1, 1, "0", 1], [1, 0, 1, "0", 1], [0, 0, 1, "1", 0]]);
  expect(rounds.every(r => r.agrees)).toBe(true);
  for (const round of rounds) expect(processFrame(trace, round.step).cells.find(([p]) => p === round.position)?.[1]).toBe(round.symbol);
  expect(processMilestones(trace, project).some(s => s.title.includes("本轮结果位"))).toBe(true);
  const lessons = buildRuleLessons(project), explained = new Map(lessons.states.flatMap(state => state.rules.map(r => [ruleGuideKey(r.rule), r])));
  for (const id of trace.ruleIds) expect(explained.has(ruleGuideKey(trace.rules[id]))).toBe(true);
});
it("reconstructs checkpoints and picks the actual wildcard rule rather than inventing an exact match", () => {
  const project = { input: "1".repeat(260), blankSymbol: "_", initialState: "q", haltStates: "H", acceptStates: "", rejectStates: "", rules: "q,1->q,0,R\nq,_->H,1,N", specialSymbols: false };
  const { trace, advance } = startProcess(project);
  while (!trace.complete) advance();
  expect(processFrame(trace, 128).cells.slice(0, 129).map(([, s]) => s).join("")).toBe("0".repeat(128) + "1");
  expect(processFrame(trace, 256).head).toBe(256);
  expect(processFrame(trace, 261).cells.at(-1)).toEqual([260, "1"]);
  const fallback = startProcess({ ...project, input: "A", rules: "q,->H,,N" }); fallback.advance();
  expect(fallback.trace.rules[fallback.trace.ruleIds[0]].readSymbol).toBe("");
  expect(fallback.trace.records[0].readSymbol).toBe("A");
});
it("uses the actual numeric state names and their matching rule explanations", () => {
  const project = literalArithmeticExample(exampleVariant(examples.binaryAdd, "numeric", "flat"));
  const { trace, advance } = startProcess(project); for (let i = 0; i < 12; i++) advance();
  const frame = processFrame(trace, 12); expect(frame.state).toMatch(/^\d/);
  const rule = trace.rules[trace.ruleIds[11]];
  expect(project.ruleGuide?.rules[ruleGuideKey(rule)]?.purpose).toBeTruthy();
  expect(buildRuleLessons(project).compilerRuleCount).toBeGreaterThan(0);
});
