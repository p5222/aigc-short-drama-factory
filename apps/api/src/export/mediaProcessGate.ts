import { integerSetting } from "../queue/runtimePolicy.js";

export type MediaProcessPolicy = { concurrency: number; maxQueued: number; waitTimeoutMs: number };

export function mediaProcessPolicy(env: Record<string, string | undefined> = process.env): MediaProcessPolicy {
  return {
    concurrency: integerSetting(env, "MEDIA_PROCESS_CONCURRENCY", 1, 16),
    maxQueued: integerSetting(env, "MEDIA_PROCESS_MAX_QUEUED", 16, 128),
    waitTimeoutMs: integerSetting(env, "MEDIA_PROCESS_WAIT_TIMEOUT_MS", 120_000, 900_000)
  };
}

export class MediaProcessCapacityError extends Error {
  constructor(readonly code: "queue_full" | "queue_timeout") {
    super(code === "queue_full" ? "媒体处理队列已满，请稍后重试。" : "媒体处理等待超时，本次排队未启动进程。");
    this.name = "MediaProcessCapacityError";
  }
}

type Waiter = {
  resolve: (release: () => void) => void;
  reject: (error: Error) => void;
  deadline: number;
  timer: ReturnType<typeof setTimeout>;
};

/** Process-local FIFO admission for CPU/GPU child processes, not paid provider
 * requests. Multi-process deployments must budget the sum of all local caps. */
export class MediaProcessGate {
  private active = 0;
  private readonly waiting: Waiter[] = [];
  private readonly policy: MediaProcessPolicy;

  constructor(policy: MediaProcessPolicy) {
    for (const [key, value] of Object.entries(policy)) {
      if (!Number.isSafeInteger(value) || value < 1) throw new Error(`Invalid media process ${key}`);
    }
    this.policy = { ...policy };
  }

  get snapshot() {
    return { active: this.active, queued: this.waiting.length };
  }

  async run<T>(operation: () => Promise<T>): Promise<T> {
    const release = await this.acquire();
    try {
      return await operation();
    } finally {
      release();
    }
  }

  private acquire(): Promise<() => void> {
    if (this.active < this.policy.concurrency) {
      this.active += 1;
      return Promise.resolve(this.releaseOnce());
    }
    if (this.waiting.length >= this.policy.maxQueued) {
      return Promise.reject(new MediaProcessCapacityError("queue_full"));
    }
    return new Promise((resolve, reject) => {
      const waiter: Waiter = {
        resolve, reject,
        deadline: Date.now() + this.policy.waitTimeoutMs,
        timer: setTimeout(() => {
          const index = this.waiting.indexOf(waiter);
          if (index < 0) return;
          this.waiting.splice(index, 1);
          reject(new MediaProcessCapacityError("queue_timeout"));
        }, this.policy.waitTimeoutMs)
      };
      this.waiting.push(waiter);
    });
  }

  private releaseOnce(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      let next: Waiter | undefined;
      while ((next = this.waiting.shift())) {
        clearTimeout(next.timer);
        // Event-loop stalls must not admit a request past its deadline.
        if (Date.now() >= next.deadline) {
          next.reject(new MediaProcessCapacityError("queue_timeout"));
          continue;
        }
        next.resolve(this.releaseOnce());
        return;
      }
      this.active -= 1;
    };
  }
}

let processGate: MediaProcessGate | undefined;

export function withMediaProcessSlot<T>(operation: () => Promise<T>) {
  processGate ??= new MediaProcessGate(mediaProcessPolicy());
  return processGate.run(operation);
}
