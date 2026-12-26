import { config } from "dotenv";
import { Pool } from "pg";
import { createHash, randomUUID } from "node:crypto";
import { convertLegacyDocument, type EditorNode } from "../lib/content-model";
import { learningAgentConfig as cfg } from "./learning-agent-config";
import { generateQuestions, informalText, type ModelCall } from "./learning-agent-pipeline";
import { chatGPTDisconnect, chatGPTModels, chatGPTResponse, chatGPTSignIn, chatGPTStatus } from "./learning-agent-chatgpt";

config({ path: ".env.local", quiet: true });
type Request = { action: string; [key: string]: any };
let req: Request;
let pool: Pool | undefined;
function db() {
  if (process.env.DASHBOARD_DATABASE_MODE !== "test" || !process.env.DATABASE_URL) throw new Error("Configure the dashboard test database in dashboard/.env.local.");
  return pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
}
async function setup() {
  await db().query(`CREATE TABLE IF NOT EXISTS "LearningAnnotation" (
    id text PRIMARY KEY, "postId" text NOT NULL, "postTitle" text NOT NULL,
    "blockId" text, "blockPath" jsonb NOT NULL, "rangeStart" integer NOT NULL, "rangeEnd" integer NOT NULL,
    excerpt text NOT NULL, context text NOT NULL, question text NOT NULL, reason text NOT NULL,
    rating text, "followUp" text NOT NULL DEFAULT 'unknown', settings jsonb NOT NULL,
    "createdAt" timestamptz NOT NULL DEFAULT now()
  ); CREATE TABLE IF NOT EXISTS "LearningThread" (
    id text PRIMARY KEY, "annotationId" text REFERENCES "LearningAnnotation"(id) ON DELETE CASCADE,
    "createdAt" timestamptz NOT NULL DEFAULT now()
  ); CREATE TABLE IF NOT EXISTS "LearningMessage" (
    id text PRIMARY KEY, "threadId" text NOT NULL REFERENCES "LearningThread"(id) ON DELETE CASCADE,
    role text NOT NULL, content text NOT NULL, settings jsonb NOT NULL DEFAULT '{}'::jsonb, "createdAt" timestamptz NOT NULL DEFAULT now()
  ); ALTER TABLE "LearningMessage" ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb;
  CREATE TABLE IF NOT EXISTS "LearningGenerationRun" (
    id text PRIMARY KEY, "postId" text NOT NULL, model text NOT NULL, status text NOT NULL,
    "startedAt" timestamptz NOT NULL DEFAULT now(), "finishedAt" timestamptz,
    "durationMs" bigint, trace jsonb NOT NULL DEFAULT '[]'::jsonb, error text
  );`);
}
async function ollama(path: string, body?: unknown) {
  let res: Response;
  try { res = await fetch(`http://127.0.0.1:11434/api/${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(300000) } : { signal: AbortSignal.timeout(5000) }); }
  catch { throw new Error("Cannot connect to Ollama. Start Ollama and reconnect."); }
  if (!res.ok) throw new Error(`Ollama returned ${res.status}: ${(await res.text()).slice(0, 500)}`);
  return res.json();
}
function plain(node: EditorNode): string { return node.text ?? (node.content ?? []).map(plain).join(""); }
function blocks(nodes: EditorNode[], path: number[] = []): { id: string | null; path: number[]; text: string }[] {
  return nodes.flatMap((node, i) => {
    const p = [...path, i];
    if (["paragraph", "heading", "codeBlock"].includes(node.type)) { const text = plain(node); return text.trim() ? [{ id: typeof node.attrs?.blockId === "string" ? node.attrs.blockId : null, path: p, text }] : []; }
    return blocks(node.content ?? [], p);
  });
}
async function main() {
  if (req.action === "models") { const result = await ollama("tags"); return result.models.map((m: any) => m.name); }
  if (req.action === "chatgptStatus") return chatGPTStatus();
  if (req.action === "chatgptSignIn") return chatGPTSignIn();
  if (req.action === "chatgptModels") return chatGPTModels();
  if (req.action === "chatgptDisconnect") return chatGPTDisconnect();
  if (["generate", "send"].includes(req.action) && typeof req.model === "string" && req.model.startsWith("chatgpt:") && req.creditsDisabledConfirmed !== true) throw new Error("Confirm that credit use for apps is disabled in ChatGPT Settings before using your plan.");
  if (req.action === "posts") return (await db().query('SELECT id, title, status FROM "Post" WHERE title ILIKE $1 ORDER BY "publishedAt" DESC LIMIT 100', [`%${req.search ?? ""}%`])).rows;
  await setup();
  if (req.action === "generationRun") return (await db().query('SELECT * FROM "LearningGenerationRun" WHERE id=$1', [req.id])).rows[0] ?? null;
  if (req.action === "annotations") return (await db().query(`SELECT a.*, EXISTS(SELECT 1 FROM "LearningThread" t JOIN "LearningMessage" m ON m."threadId"=t.id WHERE t."annotationId"=a.id AND m.role='user') AS replied FROM "LearningAnnotation" a ORDER BY a."createdAt" DESC`)).rows;
  if (req.action === "generate") {
    if (typeof req.model !== "string" || !req.model) throw new Error("Select a model.");
    const startTime = performance.now();
    const runId = randomUUID();
    const trace: { stage: string; prompt: string; response?: string; durationMs: number; error?: string }[] = [];
    await db().query('INSERT INTO "LearningGenerationRun" (id,"postId",model,status) VALUES ($1,$2,$3,$4)', [runId, req.postId, req.model, "running"]);
    try {
    const rows = await db().query('SELECT p.title, p.content, d.content AS dashboard FROM "Post" p LEFT JOIN "DashboardPostContent" d ON d."postId"=p.id WHERE p.id=$1', [req.postId]);
    if (!rows.rowCount) throw new Error("Post not found.");
    const row = rows.rows[0]; const legacy = convertLegacyDocument(row.content); const current = row.dashboard;
    const doc = current && blocks(current.content ?? []).length ? current : legacy;
    const sourceHash = createHash("sha256").update(JSON.stringify({ title: row.title, content: doc })).digest("hex");
    const all = blocks(doc.content ?? []); if (!all.length) throw new Error("This post has no readable text blocks.");
    const call: ModelCall = async (prompt, json, stage = "unknown") => {
      const callStart = performance.now();
      try {
        if (Buffer.byteLength(prompt, "utf8") > cfg.contextTokens - cfg.maxOutputTokens - 128) throw new Error("The review input is too large for the configured context. Reduce the chunk size.");
        const content = req.model.startsWith("chatgpt:")
          ? await chatGPTResponse(req.model.slice("chatgpt:".length), [{ role: "user", content: prompt }], json)
          : (await ollama("chat", { model: req.model, stream: false, think: cfg.thinking, ...(json ? { format: "json" } : {}), options: { temperature: cfg.temperature, num_ctx: cfg.contextTokens, num_predict: cfg.maxOutputTokens }, messages: [{ role: "user", content: prompt }] })).message?.content;
        if (!content) throw new Error("The model returned an empty response.");
        trace.push({ stage, prompt, response: content, durationMs: Math.round(performance.now() - callStart) });
        return content;
      } catch (error) {
        trace.push({ stage, prompt, error: error instanceof Error ? error.message : String(error), durationMs: Math.round(performance.now() - callStart) });
        throw error;
      }
    };
    const candidates = await generateQuestions(row.title, all, call);
    const durationMs = Math.round(performance.now() - startTime);
    const created = [];
    const client = await db().connect();
    try {
    await client.query("BEGIN");
    for (const c of candidates) {
      const block = all[c.block]; const start = block.text.indexOf(c.excerpt);
      const settings = { model: req.model, ...cfg, provider: req.model.startsWith("chatgpt:") ? "chatgpt-plan" : "ollama", effectiveModelOptions: req.model.startsWith("chatgpt:") ? { note: "ChatGPT plan does not accept temperature, max_output_tokens, or Ollama thinking settings." } : { temperature: cfg.temperature, contextTokens: cfg.contextTokens, maxOutputTokens: cfg.maxOutputTokens, thinking: cfg.thinking }, reviewVersion: "whole-post-review-v2", runId, durationMs, sourceHash, relatedPassages: c.relatedPassages.map(p => ({ ...p, blockId: all[p.block].id, blockPath: all[p.block].path })) };
      const result = await client.query(`INSERT INTO "LearningAnnotation" (id,"postId","postTitle","blockId","blockPath","rangeStart","rangeEnd",excerpt,context,question,reason,settings) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`, [randomUUID(), req.postId, row.title, block.id, JSON.stringify(block.path), start, start + c.excerpt.length, c.excerpt, block.text, c.question, c.reason, JSON.stringify(settings)]);
      created.push(result.rows[0]);
    }
    await client.query('UPDATE "LearningGenerationRun" SET status=$2,"finishedAt"=now(),"durationMs"=$3,trace=$4 WHERE id=$1', [runId, "completed", durationMs, JSON.stringify(trace)]);
    await client.query("COMMIT");
    } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
    return { annotations: created, runId, durationMs, sourceHash };
    } catch (error) {
      await db().query('UPDATE "LearningGenerationRun" SET status=$2,"finishedAt"=now(),"durationMs"=$3,trace=$4,error=$5 WHERE id=$1', [runId, "failed", Math.round(performance.now() - startTime), JSON.stringify(trace), error instanceof Error ? error.message : String(error)]);
      throw error;
    }
  }
  if (req.action === "update") { if (![null, "interesting", "neutral", "not_interesting"].includes(req.rating) || !["unknown", "yes", "no"].includes(req.followUp)) throw new Error("Invalid evaluation."); await db().query('UPDATE "LearningAnnotation" SET rating=$2,"followUp"=$3 WHERE id=$1', [req.id, req.rating, req.followUp]); return true; }
  if (req.action === "delete") { await db().query('DELETE FROM "LearningAnnotation" WHERE id=$1', [req.id]); return true; }
  if (req.action === "deleteThread") { await db().query('DELETE FROM "LearningThread" WHERE id=$1', [req.id]); return true; }
  if (req.action === "threads") return (await db().query(`SELECT t.*, a.question AS "annotationQuestion", a."postTitle", (SELECT content FROM "LearningMessage" m WHERE m."threadId"=t.id AND role='user' ORDER BY "createdAt", id LIMIT 1) AS title FROM "LearningThread" t LEFT JOIN "LearningAnnotation" a ON a.id=t."annotationId" WHERE EXISTS (SELECT 1 FROM "LearningMessage" m WHERE m."threadId"=t.id AND role='user') ORDER BY t."createdAt" DESC`)).rows;
  if (req.action === "messages") return (await db().query('SELECT * FROM "LearningMessage" WHERE "threadId"=$1 ORDER BY "createdAt", id', [req.threadId])).rows;
  if (req.action === "threadForAnnotation") return (await db().query('SELECT id FROM "LearningThread" WHERE "annotationId"=$1 ORDER BY "createdAt" LIMIT 1', [req.annotationId])).rows[0] ?? null;
  if (req.action === "send") {
    const text = String(req.text ?? "").trim(); if (!text || !req.model) throw new Error("Enter a message and select a model.");
    const client = await db().connect(); let id = req.threadId;
    try { await client.query("BEGIN"); if (!id) { id = randomUUID(); await client.query('INSERT INTO "LearningThread" (id,"annotationId") VALUES ($1,$2)', [id, req.annotationId || null]); } await client.query('INSERT INTO "LearningMessage" (id,"threadId",role,content,settings) VALUES ($1,$2,$3,$4,$5)', [randomUUID(), id, "user", text, JSON.stringify({ model: req.model })]); await client.query("COMMIT"); } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
    try {
      const history = (await db().query('SELECT role,content FROM "LearningMessage" WHERE "threadId"=$1 ORDER BY "createdAt",id', [id])).rows.slice(-cfg.historyMessages);
      const annotation = (await db().query('SELECT a.question,a.excerpt,a.reason FROM "LearningThread" t JOIN "LearningAnnotation" a ON a.id=t."annotationId" WHERE t.id=$1', [id])).rows[0];
      const system = `사용자에게 친근한 한국어 반말로 말하며 학습을 돕는다. '~해요', '~합니다' 같은 존댓말은 쓰지 않는다. 정답을 대신 쓰기보다 질문하고, 불확실한 사실과 출처를 지어내지 않는다. ${annotation ? `연결된 주석: ${JSON.stringify(annotation)}` : ""}`;
      const original = req.model.startsWith("chatgpt:")
        ? await chatGPTResponse(req.model.slice("chatgpt:".length), [{ role: "developer", content: system }, ...history], false)
        : (await ollama("chat", { model: req.model, stream: false, think: cfg.thinking, options: { temperature: cfg.temperature, num_ctx: cfg.contextTokens, num_predict: cfg.maxOutputTokens }, messages: [{ role: "system", content: system }, ...history] })).message?.content;
      if (!original) throw new Error("The model returned an empty response.");
      const content = await informalText(original, async (prompt) => {
        if (req.model.startsWith("chatgpt:")) return chatGPTResponse(req.model.slice("chatgpt:".length), [{ role: "user", content: prompt }], false);
        const rewrite = await ollama("chat", { model: req.model, stream: false, think: cfg.thinking, options: { temperature: cfg.temperature, num_ctx: cfg.contextTokens, num_predict: cfg.maxOutputTokens }, messages: [{ role: "user", content: prompt }] }); return rewrite.message?.content ?? "";
      });
      await db().query('INSERT INTO "LearningMessage" (id,"threadId",role,content,settings) VALUES ($1,$2,$3,$4,$5)', [randomUUID(), id, "assistant", content, JSON.stringify({ model: req.model, ...cfg, provider: req.model.startsWith("chatgpt:") ? "chatgpt-plan" : "ollama", promptVersion: "conversation-v2" })]);
      return { id };
    } catch (e) { return { id, warning: `Your message was saved, but the model did not respond: ${e instanceof Error ? e.message : String(e)}` }; }
  }
  throw new Error("Unknown operation.");
}
async function run() {
  try {
    const input = await new Promise<string>((resolve) => { let s = ""; process.stdin.setEncoding("utf8"); process.stdin.on("data", x => s += x); process.stdin.on("end", () => resolve(s)); });
    req = JSON.parse(input);
    console.log(JSON.stringify({ ok: true, data: await main() }));
  } catch (e) { console.log(JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) })); } finally { await pool?.end(); }
}
void run();
