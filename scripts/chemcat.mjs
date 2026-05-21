#!/usr/bin/env node
import { run } from "../src/index.mjs";

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

const raw = await readStdin();
const input = raw.trim() ? JSON.parse(raw) : {};
const result = await run(input);
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
