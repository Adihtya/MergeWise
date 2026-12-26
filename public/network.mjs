import { backendOrigin } from "/config.js";
const remote = backendOrigin && backendOrigin !== location.origin;
const tokenKey = "mergewise-session:" + backendOrigin;
const verifierKey = "mergewise-login:" + backendOrigin;
const hex = (buffer) =>
  [...new Uint8Array(buffer)]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
export function clearSession() {
  if (remote) sessionStorage.removeItem(tokenKey);
}
export function request(path, data) {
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
  });
}
export async function startLogin() {
  if (!remote) return location.assign("/login");
  const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
  try {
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
  if (!remote || !location.hash.startsWith("#auth=")) return;
  const code = location.hash.slice(6);
  // Remove the one-use code before any API calls or issue navigation.
  history.replaceState(null, "", location.pathname + location.search);
  const verifier = sessionStorage.getItem(verifierKey);
  sessionStorage.removeItem(verifierKey);
  if (!verifier)
    throw Error("Sign-in expired. Please sign in again in this tab.");
  const response = await request("session", { code, verifier });
  const result = await response.json();
  if (!response.ok || !/^[a-f0-9]{64}$/.test(result.token || ""))
    throw Error(result.error || "Sign-in failed. Please try again.");
  sessionStorage.setItem(tokenKey, result.token);
}
