import { inputToTape, parseTransitions, resolveInitialState, TuringMachine, type StepRecord, type Transition } from "./core";
import type { MachineProjectFields } from "./project-state";
import type { ExampleProject } from "./examples";

export interface ProcessTrace {
  initial: string; blank: string; input: Array<[number, string]>; rules: Transition[]; records: StepRecord[]; ruleIds: number[];
  checkpoints: Array<{ step: number; cells: Array<[number, string]> }>;
  reason: string; complete: boolean;
}
const split = (s: string) => s.split(",").map(x => x.trim()).filter(Boolean);
export function startProcess(project: MachineProjectFields) {
  const options = { specialSymbols: project.specialSymbols, haltStates: split(project.haltStates), acceptStates: split(project.acceptStates), rejectStates: split(project.rejectStates) };
  const parsed = parseTransitions(project.rules, options);
  if (parsed.errors.length) throw new Error(parsed.errors[0]);
  const initial = resolveInitialState(parsed, project.initialState), input = inputToTape(project.input, project.blankSymbol, project.specialSymbols);
  const machine = new TuringMachine({ ...options, blankSymbol: project.blankSymbol, initialState: initial, transitions: parsed.transitions }, input);
  const ids = new Map(parsed.transitions.map((r, i) => [r, i]));
  const trace: ProcessTrace = { initial, blank: project.blankSymbol, input, rules: parsed.transitions, records: [], ruleIds: [], checkpoints: [{ step: 0, cells: input }], reason: "尚未完成", complete: false };
  const advance = () => {
    const rule = machine.transitionFor(machine.currentState, machine.tape.read(machine.headPosition));
    const result = machine.step();
    if (result.record) {
      trace.records.push(result.record); trace.ruleIds.push(ids.get(rule!)!);
      if (machine.stepCount % 128 === 0) trace.checkpoints.push({ step: machine.stepCount, cells: machine.tape.entries() });
    }
    if (result.stopped) { trace.complete = true; trace.reason = result.reason!; }
    return result.stopped;
  };
  return { trace, advance };
}
export function processFrame(trace: ProcessTrace, step: number) {
  step = Math.max(0, Math.min(trace.records.length, Math.floor(step)));
  const checkpoint = trace.checkpoints[Math.floor(step / 128)] ?? trace.checkpoints[0], cells = new Map(checkpoint.cells);
  for (let i = checkpoint.step; i < step; i++) {
    const r = trace.records[i]; if (r.writeSymbol === trace.blank) cells.delete(r.headBefore); else cells.set(r.headBefore, r.writeSymbol);
  }
  const previous = trace.records[step - 1];
  return { step, state: previous?.toState ?? trace.initial, head: previous?.headAfter ?? 0, cells: [...cells].sort((a, b) => a[0] - b[0]) as Array<[number, string]> };
}
export function stackIdentity(symbol: string, project: ExampleProject) {
  const meaning = project.ruleGuide?.symbols[symbol] ?? "";
  const match = meaning.match(/^属于 (.+?)（(.+?)） 的值 ("(?:[^"\\]|\\.)*")/);
  if (!match) return null;
  return { stack: match[1], meaning: match[2], value: JSON.parse(match[3]) as string };
}
export function processMilestones(trace: ProcessTrace, project: ExampleProject) {
  const stages = [{ step: 0, title: "初始输入，尚未搬运" }], stacks = new Set<string>();
  let printing = false, cleaning = false;
  for (const record of trace.records) {
    if (record.writeSymbol !== record.readSymbol) {
      const identity = stackIdentity(record.writeSymbol, project);
      if (identity && !stacks.has(identity.stack)) { stacks.add(identity.stack); stages.push({ step: record.step, title: `开始写入${identity.meaning}（${identity.stack}）` }); }
      if (identity?.meaning.includes("加法本轮结果位")) stages.push({ step: record.step, title: `本轮结果位 ${identity.value}：实际写入 ${record.writeSymbol}` });
      if (!printing && record.headBefore >= 0 && /^[01]$/.test(record.writeSymbol) && !/^[01]$/.test(record.readSymbol)) { printing = true; stages.push({ step: record.step, title: "开始把最终数位写回原输入区域" }); }
    }
    if (!cleaning && record.fromState === "B.c") { cleaning = true; stages.push({ step: record.step, title: "开始擦除已用完的工作区" }); }
  }
  if (stages.at(-1)?.step !== trace.records.length) stages.push({ step: trace.records.length, title: trace.complete ? "停止后的实际纸带" : "本次预览记录到此" });
  return stages;
}
export function additionRounds(trace: ProcessTrace, project: ExampleProject) {
  const match = project.input.match(/^([01]+)\+([01]+)$/); if (!match) return [];
  const a = [...match[1]].reverse(), b = [...match[2]].reverse(); let carry = 0;
  return trace.records.flatMap(record => {
    const identity = stackIdentity(record.writeSymbol, project);
    return record.writeSymbol !== record.readSymbol && identity?.meaning.includes("加法本轮结果位") ? [{ record, identity }] : [];
  }).map(({ record, identity }, i) => {
    const left = Number(a[i] ?? 0), right = Number(b[i] ?? 0), incoming = carry, sum = left + right + incoming; carry = Math.floor(sum / 2);
    return { step: record.step, left, right, incoming, bit: identity.value, outgoing: carry, symbol: record.writeSymbol, position: record.headBefore, agrees: Number(identity.value) === sum % 2 };
  });
}
