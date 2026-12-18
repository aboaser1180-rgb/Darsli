const CLIENT_ID_STORAGE_KEY = "darsli_client_id_v1";

export function getClientId(): string {
  try {
    let existing = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (!existing) {
      const rand =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      existing = `stu-${rand}`;
      localStorage.setItem(CLIENT_ID_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return "stu-session";
  }
}

export function resetClientId(): string {
  try {
    const rand =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const next = `stu-${rand}`;
    localStorage.setItem(CLIENT_ID_STORAGE_KEY, next);
    return next;
  } catch {
    return `stu-${Date.now()}`;
  }
}
