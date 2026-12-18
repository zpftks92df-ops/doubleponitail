"use strict";
const $ = selector => document.querySelector(selector);
const form = $("#chat-main form"), input = $("#prompt");
const log = $("#log"), statusLine = $("#status"), send = $("#send");
const historyPairs = [];
let controller;
const keyField = $("#api-key"), settings = $("#settings");
function clearKey() {
  controller?.abort();
  keyField.value = "";
  settings.open = true;
}
$("#clear-key").onclick = () => { clearKey(); keyField.focus(); };
window.addEventListener("pagehide", clearKey);

function bubble(role, text) {
  const item = document.createElement("article");
  item.className = role;
  item.textContent = text;
  log.append(item);
  log.scrollTop = log.scrollHeight;
  return item;
}

function context(question) {
  const messages = [{ role: "user", content: question }];
  let length = question.length;
  for (const pair of historyPairs.slice(-5).reverse()) {
    length += pair[0].content.length + pair[1].content.length;
    if (length > 8000) break;
    messages.unshift(...pair);
  }
  return messages;
}

async function readStream(response, item) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "", answer = "", truncated = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw Error("回复中断，请重新发送。");
      const lines = (buffer + value).split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") {
          if (!answer.trim()) throw Error("没有收到回复，请重试。");
          if (truncated) statusLine.textContent = "回复达到模型长度上限，可发送“继续”。";
          return answer;
        }
        const part = JSON.parse(data).choices?.[0];
        if (part?.finish_reason === "length") truncated = true;
        const delta = part?.delta?.content;
        if (!delta) continue;
        const follow = log.scrollHeight - log.clientHeight - log.scrollTop < 60;
        if (!answer) item.textContent = "";
        answer += delta;
        item.append(delta);
        if (follow) log.scrollTop = log.scrollHeight;
      }
    }
  } finally { reader.cancel().catch(() => {}); }
}

form.onsubmit = async event => {
  event.preventDefault();
  if (controller) return controller.abort();
  const question = input.value.trim();
  if (!question || !accessCode) return;
  if (!keyField.value.trim()) {
    settings.open = true;
    keyField.focus();
    statusLine.textContent = "请先输入自己的 DeepSeek API Key。";
    return;
  }
  controller = new AbortController();
  statusLine.textContent = "";
  $("#intro").hidden = true;
  const user = bubble("user", question);
  const reply = bubble("assistant", "正在连接…");
  input.disabled = $("#reset").disabled = true;
  input.value = "";
  send.textContent = "停止";
  try {
    await verifyAccess(accessCode, controller.signal);
    settings.open = false;
    const response = await fetch("https://api.deepseek.com/chat/completions", {
      credentials: "omit", referrerPolicy: "no-referrer",
      method: "POST", redirect: "error", signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + keyField.value.trim() },
      body: JSON.stringify({ messages: context(question), model: $("#model").value,
        stream: true, thinking: { type: $("#thinking").checked ? "enabled" : "disabled" } })
    });
    if (!response.ok) {
      settings.open = true;
      if (response.status === 401) keyField.value = "";
      throw Error(({401:"API Key 无效，请重新输入。",402:"DeepSeek 账户余额不足。",
        403:"DeepSeek 拒绝了此请求。",429:"DeepSeek 请求繁忙，请稍后重试。"
      })[response.status] || "DeepSeek 请求失败，请稍后重试。");
    }
    const answer = await readStream(response, reply);
    historyPairs.push([{ role: "user", content: question }, { role: "assistant", content: answer }]);
  } catch (error) {
    const stopped = controller.signal.aborted;
    statusLine.textContent = stopped ? "已停止，本轮未加入上下文。" :
      error instanceof TypeError || error instanceof SyntaxError ? "连接异常，请稍后重试。" : error.message;
    if (!stopped || reply.textContent === "正在连接…") {
      user.remove();
      reply.remove();
      input.value = question;
      $("#intro").hidden = !!log.querySelector("article");
    } else reply.append("（已停止）");
  } finally {
    controller = null;
    send.textContent = "发送";
    input.disabled = $("#reset").disabled = false;
    if (accessCode) input.focus();
    else {
      $("#reset").click();
      clearKey();
      chatMain.hidden = true;
      requestAccess("授权已失效，请重新验证。");
    }
  }
};

input.onkeydown = event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing && !matchMedia("(pointer: coarse)").matches) {
    event.preventDefault();
    form.requestSubmit();
  }
};
$("#reset").onclick = () => {
  historyPairs.length = 0;
  log.querySelectorAll("article").forEach(item => item.remove());
  $("#intro").hidden = false;
  statusLine.textContent = input.value = "";
  input.focus();
};
