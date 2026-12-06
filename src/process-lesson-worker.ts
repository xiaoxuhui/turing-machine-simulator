import { startProcess } from "./process-lesson";
import type { MachineProjectFields } from "./project-state";
self.onmessage = async ({ data }: MessageEvent<MachineProjectFields>) => {
  try {
    const { trace, advance } = startProcess(data);
    while (trace.records.length < 10000 && !trace.complete) {
      const end = Math.min(10000, trace.records.length + 500);
      while (trace.records.length < end && !advance()) { /* All records are real tape steps. */ }
      self.postMessage({ type: "progress", steps: trace.records.length });
      if (!trace.complete) await new Promise(resolve => setTimeout(resolve, 0));
    }
    self.postMessage({ type: "complete", trace });
  } catch (error) { self.postMessage({ type: "error", message: error instanceof Error ? error.message : "运行过程生成失败。" }); }
};
