const TOKEN_KEY = "lr_token";
const NAME_KEY = "lr_name";

export function getUserToken(): string {
  try {
    let token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      token = crypto.randomUUID();
      localStorage.setItem(TOKEN_KEY, token);
    }
    return token;
  } catch {
    return crypto.randomUUID();
  }
}

export function getSavedName(): string {
  try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; }
}

export function saveName(name: string) {
  try { localStorage.setItem(NAME_KEY, name); } catch {}
}

export function tokenHeaders(): HeadersInit {
  return { "x-user-token": getUserToken() };
}
