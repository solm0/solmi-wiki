import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { createChatGPT } from "../vendor/siwc-local/src/index";
import type { CredentialEncryption, ResponseInputMessage } from "../vendor/siwc-local/src/types";

// The helper encrypts SDK credentials with a key stored in the macOS Keychain.
// Secrets travel through pipes only, never through arguments or application logs.
const helper = resolve(process.cwd(), "../mac-launcher/dist/Min3rd Launcher.app/Contents/MacOS/Min3rdCredentialHelper");
function crypt(action: "encrypt" | "decrypt", value: string): string {
  const result = spawnSync(helper, [], { input: JSON.stringify({ action, value }), encoding: "utf8", timeout: 30000, maxBuffer: 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error("Unable to access the ChatGPT credential key in macOS Keychain.");
  const payload = JSON.parse(result.stdout) as { value?: unknown };
  if (typeof payload.value !== "string") throw new Error("Unable to process ChatGPT credentials.");
  return payload.value;
}
const encryption: CredentialEncryption = {
  id: "min3rd-keychain-aes-gcm-v1",
  isAvailable: () => existsSync(helper),
  encrypt: (plain) => Buffer.from(crypt("encrypt", plain), "base64"),
  decrypt: (cipher) => crypt("decrypt", Buffer.from(cipher).toString("base64")),
};
const chatgpt = createChatGPT({ appName: "Min3rd Launcher", appId: "min3rd-launcher", redirectPort: 0,
  storageDir: join(process.env.HOME ?? "", "Library", "Application Support", "Min3rd Launcher", "ChatGPT"),
  credentialEncryption: encryption, sendHostId: true });

export async function chatGPTStatus() { return chatgpt.getSession(); }
export async function chatGPTSignIn() { return chatgpt.signIn(); }
export async function chatGPTModels() { return chatgpt.listModels(); }
export async function chatGPTDisconnect() { return chatgpt.disconnect(); }
export async function chatGPTResponse(model: string, messages: ResponseInputMessage[], json: boolean) {
  const session = await chatgpt.getSession();
  if (!session.sharing) throw new Error("Sign in with ChatGPT and enable plan usage first.");
  const result = await chatgpt.streamResponse({ model, input: messages,
    ...(json ? { instructions: "Return only a valid JSON object, without Markdown or extra text." } : {}),
    signal: AbortSignal.timeout(300000) });
  if (!result.text.trim()) throw new Error("ChatGPT returned an empty response.");
  return result.text;
}
