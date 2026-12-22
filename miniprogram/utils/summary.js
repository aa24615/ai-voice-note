"use strict";

const CHUNK_LIMIT = 8000;
const SINGLE_LIMIT = 12000;

function normalizeTranscript(transcript) {
  return String(transcript || "").replace(/\r\n/g, "\n").trim();
}

function splitLongLine(line, chunks) {
  for (let i = 0; i < line.length; i += CHUNK_LIMIT) {
    chunks.push(line.slice(i, i + CHUNK_LIMIT));
  }
}

function splitTranscript(transcript) {
  const text = normalizeTranscript(transcript);
  if (text.length <= SINGLE_LIMIT) {
    return [text];
  }
  const chunks = [];
  let current = "";
  for (const line of text.split("\n")) {
    if (line.length > CHUNK_LIMIT) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      splitLongLine(line, chunks);
      continue;
    }
    const next = current.length === 0 ? line : `${current}\n${line}`;
    if (next.length > CHUNK_LIMIT) {
      if (current) chunks.push(current);
      current = line;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function buildSingleMessages(transcript, systemPrompt) {
  return [
    { role: "system", content: systemPrompt },
    { role: "user", content: transcript },
  ];
}

function buildChunkMessages(chunk, index, total, systemPrompt) {
  return [
    { role: "system", content: systemPrompt },
    {
      role: "user",
      content: `下面是同一场录音转写的第 ${index}/${total} 段。只整理这一段的要点，用条目列出，不要写总标题，不要编造。\n\n${chunk}`,
    },
  ];
}

function buildMergeMessages(chunkSummaries, systemPrompt) {
  const body = chunkSummaries.map((item, index) => `## 第 ${index + 1} 段\n${item}`).join("\n\n");
  return [
    { role: "system", content: systemPrompt },
    {
      role: "user",
      content: `下面是同一场录音分段整理出的要点，请合并成一份完整纪要，去掉重复，按你被要求的结构输出。\n\n${body}`,
    },
  ];
}

function planSummary(transcript, systemPrompt) {
  const text = normalizeTranscript(transcript);
  if (!text) {
    const error = new Error("没有可总结的文字");
    error.code = "EMPTY_TRANSCRIPT";
    throw error;
  }
  const parts = splitTranscript(text);
  if (parts.length === 1) {
    return { mode: "single", calls: [buildSingleMessages(parts[0], systemPrompt)] };
  }
  return {
    mode: "chunked",
    calls: parts.map((chunk, index) => buildChunkMessages(chunk, index + 1, parts.length, systemPrompt)),
  };
}

function chatCompletionsUrl(baseUrl) {
  const trimmed = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error("接口地址需要以 http:// 或 https:// 开头");
  }
  return `${trimmed}/chat/completions`;
}

function buildChatRequest(messages, settings) {
  const temperature = settings && typeof settings.temperature === "number" ? settings.temperature : 0.3;
  return {
    model: settings.model,
    temperature,
    messages,
  };
}

function redactSecrets(text, secrets) {
  let out = String(text || "");
  for (const secret of secrets || []) {
    if (typeof secret === "string" && secret.length >= 4) {
      out = out.split(secret).join("***");
    }
  }
  return out;
}

function extractChatContent(data) {
  const choice = data && Array.isArray(data.choices) ? data.choices[0] : null;
  const message = choice && choice.message;
  let content = message && message.content;
  if (Array.isArray(content)) {
    content = content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part.text === "string") return part.text;
        return "";
      })
      .join("");
  }
  if (typeof content !== "string" || content.trim() === "") {
    throw new Error("模型没有返回总结内容");
  }
  return content.trim();
}

function parseChatError(status, bodyText, secrets) {
  let message = "";
  try {
    const data = JSON.parse(bodyText);
    const raw = (data && data.error && (data.error.message || data.error)) || (data && data.message) || "";
    message = typeof raw === "string" ? raw : JSON.stringify(raw);
  } catch {
    message = String(bodyText || "");
  }
  message = redactSecrets(message, secrets).slice(0, 400);
  return `总结失败（HTTP ${status}）${message ? `：${message}` : ""}`;
}

function optionalOrganizationHeader(settings) {
  const organization = settings && typeof settings.organization === "string" ? settings.organization.trim() : "";
  if (!organization) return {};
  return { "OpenAI-Organization": organization };
}

module.exports = {
  CHUNK_LIMIT,
  SINGLE_LIMIT,
  buildChatRequest,
  buildMergeMessages,
  chatCompletionsUrl,
  extractChatContent,
  optionalOrganizationHeader,
  parseChatError,
  planSummary,
  redactSecrets,
};
