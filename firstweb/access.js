"use strict";
// Set this to the deployed Worker URL ending in /chat.
const endpoint = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? "http://127.0.0.1:8787/chat" : "https://doubleponitail-chat.doubleponitail.workers.dev/chat";
const transferKey = "firstweb.chat.pending";
const chatMain = document.querySelector("#chat-main");
let accessCode = "";

async function verifyAccess(code, signal) {
  if (!endpoint) throw Error("对话服务尚未上线。");
  const response = await fetch(endpoint + "/verify", {
    method: "POST", redirect: "error", signal,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + code }
  });
  if (response.status === 403) accessCode = "";
  if (response.status !== 204) throw Error(response.status === 403
    ? "访问码或当前公网 IP 未获授权。" : "暂时无法验证，请稍后再试。");
}

function unlock(code) {
  accessCode = code;
  chatMain.hidden = false;
  document.querySelector("#api-key").focus();
}

function requestAccess(message = "") {
  if (document.querySelector("#access")) return;
  const dialog = document.createElement("dialog");
  dialog.id = "access";
  dialog.setAttribute("aria-labelledby", "access-title");
  dialog.innerHTML = `
    <form>
      <strong id="access-title">进入 Chat</strong>
      <p>请输入访问码，并使用受邀时指定的网络。</p>
      <input aria-label="访问码" type="password" placeholder="访问码" autocomplete="off" maxlength="128" required autofocus>
      <div role="alert"></div>
      <div style="text-align:right"><button type="button">取消</button><button type="submit">验证并进入</button></div>
    </form>`;
  document.body.append(dialog);
  const field = dialog.querySelector("input");
  const submit = dialog.querySelector("button[type=submit]");
  const error = dialog.querySelector("[role=alert]");
  const abort = new AbortController();
  error.textContent = message;
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.onclose = () => {
    abort.abort();
    dialog.remove();
    if (chatMain?.hidden) location.replace("index.html");
  };
  dialog.querySelector("form").onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const code = field.value.trim();
    field.disabled = submit.disabled = true;
    submit.textContent = "验证中…";
    error.textContent = "";
    try {
      await verifyAccess(code, abort.signal);
      if (!dialog.open) return;
      if (chatMain) {
        unlock(code);
        dialog.close();
        document.querySelector("#api-key").focus();
      } else {
        sessionStorage.setItem(transferKey, code);
        location.assign("chat.html");
      }
    } catch (e) {
      if (!dialog.open) return;
      error.textContent = e instanceof TypeError ? "连接失败，请稍后再试。" : e.message;
      field.disabled = submit.disabled = false;
      submit.textContent = "验证并进入";
      field.select();
    }
  };
  dialog.showModal();
}

document.querySelector('a[href="chat.html"]').onclick = event => {
  event.preventDefault();
  if (chatMain && !chatMain.hidden) document.querySelector("#prompt").focus();
  else requestAccess();
};

if (chatMain) {
  let pending;
  try {
    pending = sessionStorage.getItem(transferKey);
    sessionStorage.removeItem(transferKey);
  } catch { /* Direct entry can still authenticate. */ }
  if (pending) verifyAccess(pending).then(() => unlock(pending), () => requestAccess("请重新验证。"));
  else requestAccess();
}
window.addEventListener("pageshow", event => {
  if (event.persisted) location.reload();
});
