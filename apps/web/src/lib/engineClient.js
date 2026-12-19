import GradingWorker from '../worker/grading.worker.js?worker';

/**
 * 调色 Worker 客户端：把像素计算放到后台线程，保持界面流畅。
 * 每次请求都复制一份输入像素，原始预览像素始终保留在主线程。
 */
export class EngineClient {
  constructor() {
    this.worker = new GradingWorker();
    this.pending = new Map();
    this.seq = 0;
    this.worker.onmessage = (event) => {
      const msg = event.data || {};
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      if (msg.ok) entry.resolve(msg);
      else entry.reject(new Error(msg.error || 'Worker 处理失败'));
    };
    this.worker.onerror = (event) => {
      const err = new Error(event.message || 'Worker 运行异常');
      for (const [, entry] of this.pending) entry.reject(err);
      this.pending.clear();
    };
  }

  request(type, payload, transfer = []) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ id, type, ...payload }, transfer);
    });
  }

  analyze(pixels, width, height, wantAuto = true) {
    const copy = new Uint8ClampedArray(pixels);
    return this.request('analyze', { buffer: copy.buffer, width, height, wantAuto }, [copy.buffer]);
  }

  grade(pixels, width, height, recipe) {
    const copy = new Uint8ClampedArray(pixels);
    return this.request('grade', { buffer: copy.buffer, width, height, recipe }, [copy.buffer]);
  }

  dispose() {
    this.worker.terminate();
    this.pending.clear();
  }
}