import type { Transition } from "./core";
import type { RuleGuide } from "./rule-guide";

/** Rename identities, not just their displayed labels. Each work symbol stays
 * distinct. The purpose is part of the actual symbol, not a hidden label. */
export function shortArithmeticSymbols(transitions: Transition[], input: string, guide?: RuleGuide, legacyChinese = false) {
  const symbols = [...new Set(transitions.flatMap(r => [r.readSymbol, r.writeSymbol]).filter(Boolean))];
  const reserved = new Set([...input, ...symbols.filter(s => !s.includes("#("))]);
  const aliases = new Map<string, string>();
  const roles = new Map<string, string>(), usedRoles = new Set<string>();
  const role = (stack: string, meaning: string) => {
    if (roles.has(stack)) return roles.get(stack)!;
    const names: Record<string, string> = legacyChinese ? { I: "原始", S: "待分", L: "左", R: "右", O: "结果" } : { I: "raw", S: "src", L: "left", R: "right", O: "out" };
    const choices = legacyChinese ? ["位和", "位差", "输出", "复制暂", "搬序", "暂存"] : ["sum", "diff", "print", "copy", "rev", "tmp"];
    const base = names[stack] ?? choices[meaning.includes("加法本轮结果位") ? 0 : meaning.includes("减法本轮结果位") ? 1 : meaning.includes("输出") ? 2 : meaning.includes("复制") ? 3 : meaning.includes("搬") ? 4 : 5];
    let name = base, index = 2; while (usedRoles.has(name)) name = base + index++;
    roles.set(stack, name); usedRoles.add(name); return name;
  };
  for (const symbol of symbols) {
    if (!symbol.includes("#(")) continue;
    const meaning = guide?.symbols[symbol] ?? "";
    const identity = meaning.match(/^属于 (.+?)（(.+?)） 的值 ("(?:[^"\\]|\\.)*")/);
    let base: string;
    if (identity) {
      const value = JSON.parse(identity[3]) as string;
      const tokens: Record<string, string> = legacyChinese ? { "+": "加", "-": "减", "*": "乘", "/": "除", "^": "幂", "@": "对", " ": "空格" } : { "+": "add", "-": "sub", "*": "mul", "/": "div", "^": "pow", "@": "log", " ": "space" };
      const token = tokens[value] ?? value;
      base = role(identity[1], identity[2]) + token;
    } else if (meaning.startsWith("原点") || /\.o\)/.test(symbol)) base = legacyChinese ? "原点" : "origin";
    else if (meaning.includes("占位格") || /\.g\)/.test(symbol)) base = legacyChinese ? "已取" : "used";
    else if (meaning.includes("已读入") || /\.r\)/.test(symbol)) base = legacyChinese ? "已读" : "read";
    else base = role(symbol.match(/#\(([^)]+)\)/)?.[1] ?? symbol, meaning);
    let name = base, index = 2; while (reserved.has(name)) name = `${base}${legacyChinese ? "·" : "_"}${index++}`;
    reserved.add(name); aliases.set(symbol, name);
  }
  const rename = (symbol: string) => aliases.get(symbol) ?? symbol;
  const rules = transitions.map(r => ({ ...r, readSymbol: rename(r.readSymbol), writeSymbol: rename(r.writeSymbol) }));
  let ruleGuide: RuleGuide | undefined;
  if (guide) {
    const explain = (text: string) => {
      for (const [from, to] of aliases) text = text.replaceAll(from, to);
      for (const [from, to] of roles) text = text.replaceAll(`${from}（`, `${to}（`).replaceAll(`带 ${from} 身份`, `带 ${to} 身份`);
      return text.replace("括号里的栈身份也参与匹配；它与其它栈里显示相同的字符仍是不同符号。", "这是该栈专用的工作符号，与其它栈使用不同字符。");
    };
    ruleGuide = { symbols: Object.fromEntries(Object.entries(guide.symbols).map(([symbol, text]) => [rename(symbol), explain(text)])),
      rules: Object.fromEntries(Object.entries(guide.rules).map(([key, value]) => {
        const parts = JSON.parse(key) as string[]; parts[1] = rename(parts[1]); parts[3] = rename(parts[3]);
        return [JSON.stringify(parts), { ...value, purpose: explain(value.purpose), read: explain(value.read), write: explain(value.write), move: explain(value.move), next: explain(value.next), ...(value.contexts ? { contexts: value.contexts.map(explain) } : {}) }];
      })) };
  }
  return { rules, aliases, ruleGuide };
}

/** Only used to recognize an unchanged saved copy of the earlier examples. */
export function legacyArithmeticRules(transitions: Transition[], input: string): Transition[] {
  const symbols = [...new Set(transitions.flatMap(r => [r.readSymbol, r.writeSymbol]).filter(Boolean))];
  const reserved = new Set([...input, ...symbols.filter(s => [...s].length === 1)]), names = new Map<string, string>();
  const pool = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", ...Array.from({ length: 0x2000 - 0x391 }, (_, i) => String.fromCodePoint(i + 0x391)).filter(c => /\p{L}/u.test(c))];
  let index = 0;
  for (const s of symbols) if (s.includes("#(")) { while (reserved.has(pool[index])) index++; const name = pool[index++]; reserved.add(name); names.set(s, name); }
  return transitions.map(r => ({ ...r, readSymbol: names.get(r.readSymbol) ?? r.readSymbol, writeSymbol: names.get(r.writeSymbol) ?? r.writeSymbol }));
}
