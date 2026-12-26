import { backendOrigin } from "/config.js";
const remote = backendOrigin && backendOrigin !== location.origin;
const tokenKey = "mergewise-session:" + backendOrigin;
const pendingKey = "mergewise-handoff:" + backendOrigin;
const verifierKey = "mergewise-login:" + backendOrigin;
const hex = (buffer) =>
  [...new Uint8Array(buffer)]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
export function clearSession() {
  if (remote) {
    for (const key of [tokenKey, verifierKey, pendingKey]) sessionStorage.removeItem(key);
  }
}
export function request(path, data, signal) {
  const headers = {};
  let token;
  try {
    token = remote && sessionStorage.getItem(tokenKey);
  } catch {
    // Guest discovery remains usable when browser session storage is blocked.
  }
  if (token) headers.Authorization = "Bearer " + token;
  if (data) headers["Content-Type"] = "application/json";
  return fetch((backendOrigin || "") + "/" + path, {
    method: data ? "POST" : "GET",
    headers,
    ...(data ? { body: JSON.stringify(data) } : {}),
    credentials: remote ? "omit" : "same-origin",
    cache: "no-store",
    ...(signal ? {signal} : {}),
  });
}
export async function startLogin() {
  if (!remote) return location.assign("/login");
  const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
  try {
    sessionStorage.removeItem(pendingKey);
    sessionStorage.setItem(verifierKey, verifier);
  } catch {
    throw Error("Enable browser session storage to sign in with GitHub.");
  }
  const challenge = hex(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  location.assign(backendOrigin + "/login?challenge=" + challenge);
}
export async function finishLogin() {
  if (!remote) return;
  const incoming = location.hash.startsWith("#auth=") ? location.hash.slice(6) : null;
  if (incoming !== null) {
    history.replaceState(null, "", location.pathname + location.search);
    if (!/^[a-f0-9]{64}$/.test(incoming)) throw Error("Invalid sign-in return. Please sign in again.");
    sessionStorage.setItem(pendingKey, JSON.stringify({code: incoming, until: Date.now() + 60000}));
  }
  let raw;
  try { raw = sessionStorage.getItem(pendingKey); } catch { return; }
  if (!raw) return;
  let pending;
  try { pending = JSON.parse(raw); } catch { sessionStorage.removeItem(pendingKey); return; }
  const verifier = sessionStorage.getItem(verifierKey);
  const discard = () => { sessionStorage.removeItem(pendingKey); sessionStorage.removeItem(verifierKey); };
  if (!verifier || !/^[a-f0-9]{64}$/.test(pending.code || "") || !(pending.until > Date.now())) {
    discard();
    throw Error("Sign-in expired. Please sign in again in this tab.");
  }
  let response;
  try { response = await request("session", {code: pending.code, verifier}); }
  catch {
    throw Error("Could not reach the sign-in server. Reload to retry, or sign in again.");
  }
  if (!response.ok) {
    if (response.status < 500 && response.status !== 429) discard();
    throw Error(response.status === 401 ? "Sign-in expired. Please sign in again." : "Sign-in server unavailable. Reload to retry.");
  }
  const result = await response.json();
  if (!/^[a-f0-9]{64}$/.test(result.token || "")) {
    discard();
    throw Error("Sign-in failed. Please try again.");
  }
  sessionStorage.setItem(tokenKey, result.token);
  discard();
}
