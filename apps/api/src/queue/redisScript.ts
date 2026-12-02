import type { IRedisClient } from "bullmq";

export type ScriptRedis = Pick<IRedisClient, "defineCommand" | "runCommand">;
const registered = new WeakMap<ScriptRedis, Set<string>>();

/** Use BullMQ's public adapter contract, not raw ioredis-only methods. */
export function runRedisScript(client: ScriptRedis, name: string, script: string, keys: string[], args: (string | number)[] = []): Promise<unknown> {
  let names = registered.get(client);
  if (!names) { names = new Set(); registered.set(client, names); }
  if (!names.has(name)) {
    client.defineCommand(name, { numberOfKeys: keys.length, lua: script });
    names.add(name);
  }
  return client.runCommand(name, [...keys, ...args]);
}
