import type { ExampleProject } from "./examples";
import { additionRounds, processFrame, processMilestones, stackIdentity, type ProcessTrace } from "./process-lesson";
import { buildRuleLessons, explainSymbol } from "./rule-lessons";
import { ruleGuideKey } from "./rule-guide";
import { formatTransitionSymbols } from "./rule-format";
const escape = (s: string | number) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderProcessLesson(host: HTMLElement, project: ExampleProject, autoStart = false): () => void {
  host.className = "process-lesson";
  host.innerHTML = `<h3>对着实际纸带看这个程序</h3><p>使用实验台同一份默认程序、符号名称和输入。这里记录实际转移，再逐步解释，不把演算步骤编成另一个动画。</p><button class="process-start">运行示例并生成讲解</button><button class="process-cancel" hidden>取消生成</button><p class="process-status" role="status"></p><div class="process-content"></div>`;
  const start = host.querySelector<HTMLButtonElement>(".process-start")!, cancel = host.querySelector<HTMLButtonElement>(".process-cancel")!, status = host.querySelector<HTMLElement>(".process-status")!, content = host.querySelector<HTMLElement>(".process-content")!;
  let worker: Worker | undefined, trace: ProcessTrace | undefined, selected = 0;
  const lessons = buildRuleLessons(project);
  const explanations = new Map(lessons.states.flatMap(state => state.rules.map(rule => [ruleGuideKey(rule.rule), rule.explanation] as const)));
  const show = (step: number) => {
    if (!trace) return;
    const frame = processFrame(trace, step); selected = frame.step;
    const record = trace.records[Math.max(0, frame.step - 1)], rule = trace.rules[trace.ruleIds[Math.max(0, frame.step - 1)]];
    const explanation = rule && explanations.get(ruleGuideKey(rule));
    const cells = new Map(frame.cells), all = [0, frame.head, ...cells.keys()], min = Math.min(...all) - 1, max = Math.max(...all) + 1;
    const lo = max - min <= 80 ? min : frame.head - 16, hi = max - min <= 80 ? max : frame.head + 16;
    const present = [...new Set([project.blankSymbol, ...frame.cells.map(([, s]) => s), ...(record ? [record.readSymbol, record.writeSymbol] : [])])];
    const rows = (symbols: string[]) => symbols.map(symbol => `<tr><td><button class="process-symbol" data-symbol="${escape(symbol)}">${escape(symbol)}</button></td><td>${escape(explainSymbol(symbol, project))}</td></tr>`).join("");
    const groups = new Map<string, { meaning: string; values: string[]; symbols: string[] }>();
    for (const [, symbol] of frame.cells) {
      const identity = stackIdentity(symbol, project); if (!identity) continue;
      const group = groups.get(identity.stack) ?? { meaning: identity.meaning, values: [], symbols: [] };
      group.values.push(identity.value); group.symbols.push(symbol); groups.set(identity.stack, group);
    }
    const stages = processMilestones(trace, project), rounds = additionRounds(trace, project);
    content.innerHTML = `<div class="process-controls"><button data-process="first">起点</button><button data-process="prev">上一步</button><button data-process="next">下一步</button><button data-process="stage">下一阶段</button><label>跳到实际阶段<select class="process-stage">${stages.map(stage => `<option value="${stage.step}" ${stage.step === [...stages].reverse().find(s => s.step <= selected)?.step ? "selected" : ""}>第 ${stage.step} 步：${escape(stage.title)}</option>`).join("")}</select></label></div>
      <label class="process-slider-label">已执行第 ${selected} / ${trace.records.length} 步<input class="process-slider" type="range" min="0" max="${trace.records.length}" value="${selected}" /></label>
      <p class="process-state">当前状态 <code>${escape(frame.state)}</code> · 读写头位置 <b>${frame.head}</b> · 当前读取 <code>${escape(cells.get(frame.head) ?? project.blankSymbol)}</code></p>
      <div class="process-tape" aria-label="本步实际纸带">${Array.from({ length: hi - lo + 1 }, (_, i) => { const p = lo + i; return `<div class="process-cell ${p === frame.head ? "head" : ""} ${selected && p === record?.headBefore ? "written" : ""}"><small>${p}</small><button data-symbol="${escape(cells.get(p) ?? project.blankSymbol)}">${escape(cells.get(p) ?? project.blankSymbol)}</button>${p === frame.head ? '<span aria-label="读写头">▲</span>' : ""}</div>`; }).join("")}</div>
      <p class="note">绿色框是现在要读的格子，浅黄色是刚才写入的格子。${hi - lo > 79 ? "" : max - min > 80 ? "当前展示读写头附近 33 格；完整工作区仍保留在记录中。" : "所有写入格子均在上方，数字是实际坐标。"}</p>
      <p class="process-symbol-detail" role="status">工作符号用简短英文表示用途：left0 是左操作数的 0，right1 是右操作数的 1，sum0 是本轮结果位 0，origin 是原点。点符号可查看中文说明。</p>
      <div class="process-action"><h4>${selected ? `第 ${selected} 步刚刚做了什么` : "第 1 步将做什么"}</h4>${record && rule ? `<p><code>${escape(formatTransitionSymbols(rule, project.specialSymbols))}</code></p><p>状态 <code>${escape(record.fromState)}</code> 在位置 ${record.headBefore} 读到 <code>${escape(record.readSymbol)}</code>，写成 <code>${escape(record.writeSymbol)}</code>，${record.direction === "N" ? "不移动" : record.direction === "L" ? "左移一格" : "右移一格"}，进入 <code>${escape(record.toState)}</code>。</p>${explanation ? `<p><b>这一小步的任务：</b>${escape(explanation.purpose)}</p><dl>${[["为什么读取这个", explanation.read], ["为什么写成这个", explanation.write], ["为什么这样移动", explanation.move], ["接着去哪里", explanation.next]].map(([title, detail]) => `<dt>${escape(title)}</dt><dd>${escape(detail)}</dd>`).join("")}</dl>` : ""}` : "<p>初始状态已经是终态，没有执行转移。</p>"}</div>
      <h4>这一刻各段工作数据分别是什么</h4>${groups.size ? `<ul>${[...groups].map(([name, group]) => `<li><b>${escape(name)}</b>：${escape(group.meaning)}。纸带从左到右为 <code>${escape(group.symbols.join(" "))}</code>，对应保存的值为 <code>${escape(group.values.join(" "))}</code>；最左项是这个栈先被取出的项。</li>`).join("")}</ul>` : "<p>当前没有带栈身份的工作项；初始输入或最终输出直接使用原数字。</p>"}
      <h4>当前出现的符号，逐个区分</h4><div class="process-table"><table><thead><tr><th>实际符号</th><th>这份程序中的确切含义</th></tr></thead><tbody>${rows(present)}</tbody></table></div>
      <details><summary>查看这份程序的全部符号含义</summary><div class="process-table"><table><tbody>${rows(lessons.symbols.map(s => s.symbol))}</tbody></table></div></details>
      ${rounds.length ? `<h4>把进位原理对到真正写入的那一步</h4><p>从最低位开始。下表的“写入步骤、符号名称、位置和值”来自实际运行记录；算式说明为什么写这个位。点击步骤可回到对应纸带。</p><div class="process-table"><table class="process-rounds"><thead><tr><th>实际步骤</th><th>这一轮的算式</th><th>真正写入</th><th>给下一位的进位</th></tr></thead><tbody>${rounds.map((r, i) => `<tr><td><button data-step="${r.step}">第 ${r.step} 步</button></td><td>${r.left}+${r.right}+${r.incoming}=${r.left + r.right + r.incoming}${i >= Math.max(...project.input.split("+").map(s => s.length)) ? "（剩余进位）" : ""}</td><td>位置 ${r.position}：<code>${escape(r.symbol)}</code> 保存 ${escape(r.bit)}</td><td>${r.outgoing}</td></tr>`).join("")}</tbody></table></div><p>这里先生成从低位到高位的结果，所以临时顺序是 ${escape(rounds.map(r => r.bit).join(""))}；后面的反转、输出和清理仍需实际转移，并不是立刻得到最终纸带。</p>` : ""}`;
  };
  start.onclick = () => {
    worker?.terminate(); start.disabled = true; cancel.hidden = false; status.textContent = "正在后台逐步执行示例，最多记录 10000 步…";
    worker = new Worker(new URL("./process-lesson-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      if (data.type === "progress") { status.textContent = `已记录 ${data.steps} 个实际步骤…`; return; }
      start.disabled = false; cancel.hidden = true;
      if (data.type === "error") status.textContent = data.message;
      else { trace = data.trace; const reason = ({ halt: "停机", accept: "接受", reject: "拒绝", "missing-transition": "缺少转移规则" } as Record<string, string>)[trace!.reason] ?? trace!.reason; status.textContent = trace!.complete ? `已记录完整过程：${trace!.records.length} 步，结束原因：${reason}。滑动或点击“下一阶段”逐步看。` : `已记录前 ${trace!.records.length} 步，尚未完成；不能据此判断机器不会停机。`; show(0); }
      worker?.terminate(); worker = undefined;
    };
    worker.onerror = () => { start.disabled = false; cancel.hidden = true; status.textContent = "过程生成失败，可重试。"; worker?.terminate(); worker = undefined; };
    const { input, blankSymbol, initialState, acceptStates, rejectStates, haltStates, rules, specialSymbols } = project;
    worker.postMessage({ input, blankSymbol, initialState, acceptStates, rejectStates, haltStates, rules, specialSymbols });
  };
  cancel.onclick = () => { worker?.terminate(); worker = undefined; start.disabled = false; cancel.hidden = true; status.textContent = "已取消，仍可阅读讲解或切换示例。"; };
  host.addEventListener("change", event => { if ((event.target as HTMLElement).matches(".process-stage,.process-slider")) show(Number((event.target as HTMLSelectElement).value)); });
  host.addEventListener("click", event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button"); if (!button || !trace) return;
    if (button.dataset.step) { show(Number(button.dataset.step)); content.querySelector(".process-state")?.scrollIntoView({ block: "start", behavior: "smooth" }); }
    if (button.dataset.symbol !== undefined) content.querySelector<HTMLElement>(".process-symbol-detail")!.textContent = `${button.dataset.symbol}：${explainSymbol(button.dataset.symbol, project)}`;
    const action = button.dataset.process;
    if (action) show(action === "first" ? 0 : action === "prev" ? selected - 1 : action === "next" ? selected + 1 : processMilestones(trace, project).find(s => s.step > selected)?.step ?? trace.records.length);
  });
  if (autoStart) start.click();
  return () => { worker?.terminate(); };
}
