import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = "gemini-4-hydrogen";
const FALLBACK_MODEL_NAME = "gemini-3.5-flash-lite";
const SERVER_START_TIME = Date.now();
const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString("hex");
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

interface PlatformConfig {
  announcement: string;
  maintenanceMode: boolean;
  xpMultiplier: number;
  enableExamSolver: boolean;
  enableDiscoverGames: boolean;
}

interface AdminActivityLog {
  id: string;
  timestamp: string;
  endpoint: "ask" | "solve-exam" | "tutor" | "quiz" | "admin";
  subject: string;
  summary: string;
  status: "success" | "error";
}

const platformConfig: PlatformConfig = {
  announcement: "",
  maintenanceMode: false,
  xpMultiplier: 1,
  enableExamSolver: true,
  enableDiscoverGames: true,
};

const stats = {
  totalRequests: 0,
  askCount: 0,
  examCount: 0,
  tutorCount: 0,
  quizCount: 0,
  errorCount: 0,
};

const activityLogs: AdminActivityLog[] = [];
const revokedTokenIds = new Set<string>();
const failedAttempts = new Map<string, { count: number; resetAt: number }>();
let claimedPasswordHash: string | null = null;

interface ManagedUser {
  id: string;
  name: string;
  grade: string;
  favoriteSubject: string;
  xp: number;
  weeklySolved: number;
  banned: boolean;
  banReason: string;
  lastSeenAt: string;
  createdAt: string;
}

const managedUsers = new Map<string, ManagedUser>();
const deletedUserIds = new Set<string>();

function sanitizeUserId(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64 || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return "";
  }
  return trimmed;
}

function getActiveLeaderboard() {
  return Array.from(managedUsers.values())
    .filter((u) => !u.banned)
    .sort((a, b) => b.xp - a.xp)
    .map((u) => ({
      id: u.id,
      name: u.name,
      xp: u.xp,
    }));
}

function recordActivity(
  endpoint: AdminActivityLog["endpoint"],
  subject: string,
  summary: string,
  status: AdminActivityLog["status"]
) {
  if (endpoint !== "admin") {
    stats.totalRequests += 1;
    if (endpoint === "ask") stats.askCount += 1;
    if (endpoint === "solve-exam") stats.examCount += 1;
    if (endpoint === "tutor") stats.tutorCount += 1;
    if (endpoint === "quiz") stats.quizCount += 1;
  }
  if (status === "error") {
    stats.errorCount += 1;
  }
  activityLogs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    endpoint,
    subject: subject.slice(0, 40),
    summary: summary.slice(0, 120),
    status,
  });
  if (activityLogs.length > 50) {
    activityLogs.length = 50;
  }
}

const OWNER_ADMIN_EMAIL =
  process.env.ADMIN_OWNER_EMAIL?.trim().toLowerCase() || "aboaser1180@gmail.com";

function getFirebaseWebApiKey(): string {
  const fromEnv = process.env.FIREBASE_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  try {
    const cfgPath = path.join(__dirname, "firebase-applet-config.json");
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8")) as { apiKey?: string };
      if (typeof parsed.apiKey === "string" && parsed.apiKey.trim()) {
        return parsed.apiKey.trim();
      }
    }
  } catch {
    // Ignore config read errors
  }
  return "";
}

async function verifyOwnerFirebaseIdToken(
  idToken: string
): Promise<{ ok: boolean; reason?: string }> {
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) {
    return { ok: false, reason: "إعدادات التحقق من حساب المالك غير متوفرة على الخادم." };
  }
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) {
      return { ok: false, reason: "انتهت صلاحية جلسة Google أو أن الرمز غير صالح." };
    }
    const data = (await resp.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user || !user.email || user.emailVerified !== true) {
      return { ok: false, reason: "يجب أن يكون البريد الإلكتروني في حساب Google موثّقاً." };
    }
    if (user.email.trim().toLowerCase() !== OWNER_ADMIN_EMAIL) {
      return { ok: false, reason: "هذا الحساب ليس حساب مالك الموقع المصرح له." };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "تعذر التواصل مع خدمة التحقق من حساب Google." };
  }
}

function getEnvAdminPasscode(): string {
  const raw = process.env.ADMIN_PASSCODE?.trim() || "";
  if (!raw || raw === "MY_ADMIN_PASSCODE") return "";
  return raw;
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifySecretEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash("sha256").update(a, "utf8").digest();
  const digestB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function verifyAdminPassword(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  const envPasscode = getEnvAdminPasscode();
  if (envPasscode) {
    return (
      verifySecretEqual(candidate, envPasscode) ||
      verifySecretEqual(trimmed, envPasscode)
    );
  }
  if (!claimedPasswordHash) return false;
  const parts = claimedPasswordHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, storedHex] = parts;
  const derived = crypto.scryptSync(candidate, salt, 64);
  const storedBuf = Buffer.from(storedHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function createAdminToken(): string {
  const now = Date.now();
  const payload = {
    role: "admin",
    iat: now,
    exp: now + TOKEN_TTL_MS,
    jti: crypto.randomUUID(),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", SESSION_SIGNING_KEY)
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

function verifyAdminToken(token: string): { jti: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", SESSION_SIGNING_KEY)
    .update(encodedPayload)
    .digest("base64url");

  const sigA = Buffer.from(providedSig);
  const sigB = Buffer.from(expectedSig);
  if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as { role?: string; exp?: number; jti?: string };
    if (
      parsed.role !== "admin" ||
      typeof parsed.exp !== "number" ||
      Date.now() > parsed.exp ||
      typeof parsed.jti !== "string" ||
      revokedTokenIds.has(parsed.jti)
    ) {
      return null;
    }
    return { jti: parsed.jti };
  } catch {
    return null;
  }
}

function getClientIp(req: express.Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

function checkRateLimit(ip: string): { allowed: boolean } {
  const now = Date.now();
  const record = failedAttempts.get(ip);
  if (!record || now > record.resetAt) {
    return { allowed: true };
  }
  return { allowed: record.count < 5 };
}

function registerFailedAttempt(ip: string) {
  const now = Date.now();
  const existing = failedAttempts.get(ip);
  if (!existing || now > existing.resetAt) {
    failedAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    existing.count += 1;
  }
}

function clearFailedAttempts(ip: string) {
  failedAttempts.delete(ip);
}

function requireAdmin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "غير مصرح. يرجى تسجيل الدخول بكلمة سر المدير." });
    return;
  }
  const token = authHeader.slice(7).trim();
  const verified = verifyAdminToken(token);
  if (!verified) {
    res.status(401).json({ error: "انتهت صلاحية الجلسة أو الرمز غير صالح." });
    return;
  }
  res.locals.adminTokenJti = verified.jti;
  next();
}

function isAdminAuthorizedRequest(req: express.Request): boolean {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  return Boolean(token && verifyAdminToken(token));
}

function requireActiveUser(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  if (isAdminAuthorizedRequest(req)) {
    next();
    return;
  }
  const clientId = sanitizeUserId(req.headers["x-client-id"]);
  if (clientId) {
    if (deletedUserIds.has(clientId)) {
      res.status(403).json({
        error: "تم حذف هذا الحساب من قبل المدير.",
        deleted: true,
      });
      return;
    }
    const user = managedUsers.get(clientId);
    if (user?.banned) {
      res.status(403).json({
        error: user.banReason
          ? `تم حظر حسابك من قبل المدير: ${user.banReason}`
          : "تم حظر حسابك من قبل المدير. تواصل مع الإدارة للمراجعة.",
        banned: true,
      });
      return;
    }
  }
  next();
}

let cachedAiClient: GoogleGenAI | null = null;
let cachedAiKey = "";
let primaryModelCooldownUntil = 0;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("MISSING_API_KEY");
  }
  if (!cachedAiClient || cachedAiKey !== apiKey) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { "User-Agent": "aistudio-build" },
        retryOptions: { attempts: 1 },
      },
    });
    cachedAiKey = apiKey;
  }
  return cachedAiClient;
}

function isRateLimitOrTransientError(err: unknown): boolean {
  const errObj = err as { status?: number; code?: number; statusCode?: number; name?: string } | null;
  const code = errObj?.status ?? errObj?.code ?? errObj?.statusCode;
  if (code === 429 || code === 503) return true;
  if (errObj?.name === "TimeoutError" || errObj?.name === "AbortError") return true;
  const message = err instanceof Error ? err.message : String(err);
  return (
    message.includes("RESOURCE_EXHAUSTED") ||
    message.includes("Too Many Requests") ||
    message.includes("too_many_requests") ||
    message.includes("Rate limit exceeded") ||
    message.includes("UNAVAILABLE") ||
    message.includes("timed out") ||
    message.includes("TimeoutError") ||
    message.includes("aborted") ||
    /\b429\b|\b503\b/.test(message)
  );
}

function buildFallbackInteractionParams<T extends Record<string, unknown>>(params: T): T {
  const fallbackParams: Record<string, unknown> = {
    ...params,
    model: FALLBACK_MODEL_NAME,
    store: false,
  };
  if (
    fallbackParams.generation_config &&
    typeof fallbackParams.generation_config === "object"
  ) {
    const restConfig = {
      ...(fallbackParams.generation_config as Record<string, unknown>),
    };
    delete restConfig.thinking_level;
    if (Object.keys(restConfig).length === 0) {
      delete fallbackParams.generation_config;
    } else {
      fallbackParams.generation_config = restConfig;
    }
  }
  return fallbackParams as T;
}

async function createResilientInteraction(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI["interactions"]["create"]>[0] & { stream?: false }
) {
  const useFallbackImmediately = Date.now() < primaryModelCooldownUntil;
  if (!useFallbackImmediately) {
    try {
      return await ai.interactions.create(
        { ...params, store: false },
        { retries: { strategy: "none" }, timeout: 9000 }
      );
    } catch (err) {
      if (!isRateLimitOrTransientError(err)) {
        throw err;
      }
      primaryModelCooldownUntil = Date.now() + 3 * 60 * 1000;
    }
  }

  // Fast fallback to high-quota free-tier model
  try {
    const fallbackParams = buildFallbackInteractionParams(
      params as unknown as Record<string, unknown>
    );
    return await ai.interactions.create(
      fallbackParams as Parameters<GoogleGenAI["interactions"]["create"]>[0] & {
        stream?: false;
      },
      { retries: { strategy: "none" }, timeout: 25000 }
    );
  } catch (fallbackErr) {
    if (isRateLimitOrTransientError(fallbackErr)) {
      await new Promise((resolve) => setTimeout(resolve, 750));
      return await ai.interactions.create(
        buildFallbackInteractionParams(
          params as unknown as Record<string, unknown>
        ) as Parameters<GoogleGenAI["interactions"]["create"]>[0] & {
          stream?: false;
        },
        { retries: { strategy: "none" }, timeout: 25000 }
      );
    }
    if (useFallbackImmediately && isRateLimitOrTransientError(fallbackErr)) {
      try {
        return await ai.interactions.create(
          { ...params, store: false },
          { retries: { strategy: "none" }, timeout: 20000 }
        );
      } catch (retryPrimaryErr) {
        console.error("Fallback & cooldown-bypass Gemini interaction failed:", retryPrimaryErr);
      }
    }
    console.error("Primary & fallback Gemini interaction failed:", fallbackErr);
    throw fallbackErr;
  }
}

function handleApiError(res: express.Response, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  console.error("Gemini API error:", err);
  if (message === "MISSING_API_KEY") {
    res.status(500).json({
      error: "مفتاح الخدمة غير مضبوط حالياً. يرجى التأكد من إعداد GEMINI_API_KEY في الإعدادات.",
    });
    return;
  }
  if (
    message.includes("API_KEY_INVALID") ||
    message.includes("PERMISSION_DENIED") ||
    /\b403\b/.test(message)
  ) {
    res.status(403).json({
      error: "تعذر التحقق من صلاحية المفتاح في الإعدادات (Settings > Secrets). يرجى مراجعته والمحاولة مجدداً.",
    });
    return;
  }
  if (isRateLimitOrTransientError(err)) {
    res.status(429).json({
      error:
        "تم بلوغ الحد المؤقت للطلبات المجانية الآن. انتظر 15 ثانية ثم اضغط إعادة المحاولة (أو فعّل مفتاح API بباقة مدفوعة من Settings > Secrets لرفع الحد).",
    });
    return;
  }
  res.status(500).json({
    error: "حدث خطأ أثناء معالجة طلبك. يرجى المحاولة مرة أخرى.",
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Public platform configuration (safe non-sensitive flags)
  app.get("/api/config", (_req, res) => {
    res.json(platformConfig);
  });

  // Public active leaderboard (excludes banned & deleted users)
  app.get("/api/leaderboard", (_req, res) => {
    res.json({ leaderboard: getActiveLeaderboard() });
  });

  // Public student presence sync (never allows self-unbanning or admin escalation)
  app.post("/api/users/sync", (req, res) => {
    const id = sanitizeUserId(req.body?.id);
    if (!id) {
      res.status(400).json({ error: "معرّف المستخدم غير صالح." });
      return;
    }
    if (deletedUserIds.has(id)) {
      res.json({
        banned: false,
        banReason: "",
        deleted: true,
        leaderboard: getActiveLeaderboard(),
      });
      return;
    }

    const name =
      typeof req.body?.name === "string" && req.body.name.trim()
        ? req.body.name.trim().slice(0, 60)
        : "طالب درسلي";
    const grade =
      typeof req.body?.grade === "string" && req.body.grade.trim()
        ? req.body.grade.trim().slice(0, 40)
        : "الثالث الثانوي";
    const favoriteSubject =
      typeof req.body?.favoriteSubject === "string" && req.body.favoriteSubject.trim()
        ? req.body.favoriteSubject.trim().slice(0, 40)
        : "عام";
    const xp =
      typeof req.body?.xp === "number" && Number.isFinite(req.body.xp) && req.body.xp >= 0
        ? Math.min(Math.round(req.body.xp), 1000000)
        : 0;
    const weeklySolved =
      typeof req.body?.weeklySolved === "number" &&
      Number.isFinite(req.body.weeklySolved) &&
      req.body.weeklySolved >= 0
        ? Math.min(Math.round(req.body.weeklySolved), 10000)
        : 0;

    const now = new Date().toISOString();
    const existing = managedUsers.get(id);
    if (existing) {
      existing.name = name;
      existing.grade = grade;
      existing.favoriteSubject = favoriteSubject;
      existing.xp = xp;
      existing.weeklySolved = weeklySolved;
      existing.lastSeenAt = now;
    } else {
      managedUsers.set(id, {
        id,
        name,
        grade,
        favoriteSubject,
        xp,
        weeklySolved,
        banned: false,
        banReason: "",
        lastSeenAt: now,
        createdAt: now,
      });
    }

    const current = managedUsers.get(id)!;
    res.json({
      banned: current.banned,
      banReason: current.banReason,
      deleted: false,
      leaderboard: getActiveLeaderboard(),
    });
  });

  // Admin auth status (no secrets exposed)
  app.get("/api/admin/status", (_req, res) => {
    const envConfigured = Boolean(getEnvAdminPasscode());
    const configured = envConfigured || Boolean(claimedPasswordHash);
    res.json({
      configured,
      envConfigured,
      needsSetup: !configured,
    });
  });

  // One-time admin password setup when ADMIN_PASSCODE is unset
  app.post("/api/admin/setup", (req, res) => {
    const envConfigured = Boolean(getEnvAdminPasscode());
    if (envConfigured || claimedPasswordHash) {
      res.status(409).json({
        error: "تم إعداد كلمة سر المدير مسبقاً. يرجى تسجيل الدخول.",
      });
      return;
    }

    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        error: "يجب أن تتكون كلمة السر من 8 أحرف على الأقل.",
      });
      return;
    }

    claimedPasswordHash = hashPasswordScrypt(password);
    const token = createAdminToken();
    recordActivity("admin", "النظام", "تم تفعيل كلمة سر المدير لأول مرة", "success");
    res.json({ ok: true, token });
  });

  // Admin password login
  app.post("/api/admin/login", (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(ip).allowed) {
      res.status(429).json({
        error: "تم تجاوز عدد محاولات الدخول الخاطئة. يرجى الانتظار 15 دقيقة.",
      });
      return;
    }

    const envConfigured = Boolean(getEnvAdminPasscode());
    if (!envConfigured && !claimedPasswordHash) {
      res.status(400).json({
        error: "لم يتم إعداد كلمة سر المدير بعد. قم بإنشائها أولاً.",
      });
      return;
    }

    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!password || !verifyAdminPassword(password)) {
      registerFailedAttempt(ip);
      recordActivity("admin", "الأمان", "محاولة دخول بكلمة سر غير صحيحة", "error");
      res.status(401).json({ error: "كلمة السر غير صحيحة." });
      return;
    }

    clearFailedAttempts(ip);
    const token = createAdminToken();
    recordActivity("admin", "الأمان", "تسجيل دخول ناجح إلى لوحة المدير", "success");
    res.json({ ok: true, token });
  });

  // Server-verified owner login via Firebase ID token (for forgotten password recovery)
  app.post("/api/admin/owner-login", async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(ip).allowed) {
      res.status(429).json({
        error: "تم تجاوز عدد محاولات الدخول الخاطئة. يرجى الانتظار 15 دقيقة.",
      });
      return;
    }

    const idToken = typeof req.body?.idToken === "string" ? req.body.idToken.trim() : "";
    if (!idToken) {
      res.status(400).json({ error: "رمز توثيق Google مفقود." });
      return;
    }

    const verification = await verifyOwnerFirebaseIdToken(idToken);
    if (!verification.ok) {
      registerFailedAttempt(ip);
      recordActivity("admin", "الأمان", "محاولة دخول مالك غير مصرح بها", "error");
      res.status(403).json({
        error: verification.reason || "هذا الحساب غير مصرح له بالدخول كمالك للموقع.",
      });
      return;
    }

    clearFailedAttempts(ip);
    const token = createAdminToken();
    recordActivity("admin", "الأمان", "دخول مالك الموقع عبر حساب Google الموثّق", "success");
    res.json({ ok: true, token });
  });

  // Admin logout (revoke Bearer token)
  app.post("/api/admin/logout", requireAdmin, (_req, res) => {
    const jti = res.locals.adminTokenJti as string | undefined;
    if (jti) {
      revokedTokenIds.add(jti);
    }
    res.json({ ok: true });
  });

  // Change admin password (when not locked by ADMIN_PASSCODE secret)
  app.post("/api/admin/change-password", requireAdmin, (req, res) => {
    if (getEnvAdminPasscode()) {
      res.status(400).json({
        error: "كلمة السر مضبوطة عبر متغير البيئة ADMIN_PASSCODE. يمكنك تعديلها من Settings > Secrets.",
      });
      return;
    }

    const currentPassword =
      typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
    const newPassword =
      typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

    if (!verifyAdminPassword(currentPassword)) {
      res.status(401).json({ error: "كلمة السر الحالية غير صحيحة." });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({
        error: "يجب أن تتكون كلمة السر الجديدة من 8 أحرف على الأقل.",
      });
      return;
    }

    claimedPasswordHash = hashPasswordScrypt(newPassword);
    recordActivity("admin", "الأمان", "تم تحديث كلمة سر المدير بنجاح", "success");
    res.json({ ok: true });
  });

  // Protected Admin Dashboard overview
  app.get("/api/admin/dashboard", requireAdmin, (_req, res) => {
    const users = Array.from(managedUsers.values()).sort(
      (a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime()
    );
    res.json({
      config: platformConfig,
      stats,
      logs: activityLogs,
      users,
      envConfigured: Boolean(getEnvAdminPasscode()),
      serverUptimeSeconds: Math.floor((Date.now() - SERVER_START_TIME) / 1000),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Protected Admin Users listing
  app.get("/api/admin/users", requireAdmin, (_req, res) => {
    const users = Array.from(managedUsers.values()).sort(
      (a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime()
    );
    res.json({ users });
  });

  // Protected Ban User
  app.post("/api/admin/users/:id/ban", requireAdmin, (req, res) => {
    const id = sanitizeUserId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "معرّف المستخدم غير صالح." });
      return;
    }
    const user = managedUsers.get(id);
    if (!user) {
      res.status(404).json({ error: "المستخدم غير موجود." });
      return;
    }
    const reason =
      typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 140) : "";
    user.banned = true;
    user.banReason = reason || "مخالفة سياسة الاستخدام";
    recordActivity("admin", "المستخدمون", `تم حظر المستخدم: ${user.name}`, "success");
    res.json({ ok: true, user });
  });

  // Protected Unban User
  app.post("/api/admin/users/:id/unban", requireAdmin, (req, res) => {
    const id = sanitizeUserId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "معرّف المستخدم غير صالح." });
      return;
    }
    const user = managedUsers.get(id);
    if (!user) {
      res.status(404).json({ error: "المستخدم غير موجود." });
      return;
    }
    user.banned = false;
    user.banReason = "";
    recordActivity("admin", "المستخدمون", `تم إلغاء حظر المستخدم: ${user.name}`, "success");
    res.json({ ok: true, user });
  });

  // Protected Delete User
  app.delete("/api/admin/users/:id", requireAdmin, (req, res) => {
    const id = sanitizeUserId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "معرّف المستخدم غير صالح." });
      return;
    }
    const user = managedUsers.get(id);
    if (!user) {
      res.status(404).json({ error: "المستخدم غير موجود." });
      return;
    }
    managedUsers.delete(id);
    deletedUserIds.add(id);
    recordActivity("admin", "المستخدمون", `تم حذف المستخدم نهائياً: ${user.name}`, "success");
    res.json({ ok: true });
  });

  // Protected Admin config update
  app.put("/api/admin/config", requireAdmin, (req, res) => {
    const body = req.body ?? {};
    if (typeof body.announcement === "string") {
      platformConfig.announcement = body.announcement.trim().slice(0, 240);
    }
    if (typeof body.maintenanceMode === "boolean") {
      platformConfig.maintenanceMode = body.maintenanceMode;
    }
    if (typeof body.xpMultiplier === "number" && [1, 1.5, 2].includes(body.xpMultiplier)) {
      platformConfig.xpMultiplier = body.xpMultiplier;
    }
    if (typeof body.enableExamSolver === "boolean") {
      platformConfig.enableExamSolver = body.enableExamSolver;
    }
    if (typeof body.enableDiscoverGames === "boolean") {
      platformConfig.enableDiscoverGames = body.enableDiscoverGames;
    }
    recordActivity("admin", "الإعدادات", "تم تحديث إعدادات المنصة من لوحة المدير", "success");
    res.json({ ok: true, config: platformConfig });
  });

  // Protected clear activity logs
  app.delete("/api/admin/logs", requireAdmin, (_req, res) => {
    activityLogs.length = 0;
    recordActivity("admin", "السجلات", "تم مسح سجل النشاطات", "success");
    res.json({ ok: true });
  });

  // 1. Solve homework / Summarize lesson / Extract problem from PDF, image, or file + predict exam questions
  app.post("/api/ask", requireActiveUser, async (req, res) => {
    const isAdmin = isAdminAuthorizedRequest(req);
    if (platformConfig.maintenanceMode && !isAdmin) {
      res.status(503).json({
        error: "المساعد الذكي في وضع الصيانة المؤقت حالياً من قبل الإدارة. يرجى المحاولة بعد قليل.",
      });
      return;
    }
    try {
      const {
        mode = "solve",
        answerStyle = "شرح الحل خطوة بخطوة",
        subject = "عام",
        question = "",
        fileText = "",
        imageBase64 = "",
        imageMimeType = "image/jpeg",
        documentBase64 = "",
        documentMimeType = "application/pdf",
      } = req.body ?? {};

      if (!question?.trim() && !fileText?.trim() && !imageBase64 && !documentBase64) {
        res.status(400).json({ error: "يرجى كتابة السؤال أو رفع صورة أو ملف PDF للبدء." });
        return;
      }

      const ai = getAiClient();
      const isLessonMode = mode === "summarize" || Boolean(documentBase64);
      const modeLabel =
        mode === "summarize"
          ? "قراءة الدرس وشرحه بشكل واضح ومبسط ومرتب على أفكار مستقلة"
          : mode === "translate"
          ? "ترجمة أكاديمية دقيقة بين العربية والإنجليزية مع شرح المصطلحات العلمية"
          : "حل واجب أو شرح مسألة دراسية بالتفصيل وبإيجاز واضح";
      const systemInstruction = isLessonMode
        ? `أنت معلم خبير ومساعد دراسي ذكي للطلاب العرب.
أسلوبك واضح، منظم، مبسط، ومناسب للطباعة والتسليم الأكاديمي.
المطلوب:
- وضع العمل: ${modeLabel}
- طريقة الإجابة المطلوبة: ${answerStyle}
- المادة الدراسية: ${subject}
- لا تذكر اسم أي منصة أو تطبيق أو مقدمات ترحيبية.
- إذا وُجد ملف PDF أو صورة، اقرأ أهم محتوى الدرس واستخرج فكرته ونصه الرئيسي باختصار مفيد في extractedText.
- قسّم الشرح في steps بحيث تكون كل فكرة رئيسية في قسم واضح بعنوان مخصص وشرح مرتب وسلس باللغة العربية (مع الحفاظ على المعادلات أو المصطلحات الإنجليزية بوضوح، وإذا وجد كود برمجي ضعه في خطوة مستقلة داخل \`\`\`language ... \`\`\`).
- توقع 3 أسئلة اختبار مهمة قد تأتي من نفس الدرس في predictedQuestions مع الخيارات إن وجدت والإجابة الصحيحة وسببها باختصار.
- أضف 3 إلى 4 نقاط للملخص السريع في quickSummary.`
        : `أنت خبير أكاديمي ومساعد دراسي دقيق؛ تجعل حلول الواجبات والمشاريع مرتبة كملف تقرير احترافي جاهز للطباعة والتسليم.
المطلوب:
- وضع العمل: ${modeLabel}
- طريقة الإجابة المطلوبة: ${answerStyle}
- المادة الدراسية: ${subject}
- لا تذكر اسم أي منصة أو تطبيق أو عبارات ترحيبية أبداً.
- إذا وُجدت صورة أو ملف، استخرج عنوان/ملخص السؤال بإيجاز في extractedText.
- نظّم الحل في steps بأقسام مرقمة وواضحة ومرتبة:
  1) وصف الفكرة والمطلوب في نقاط مركزة.
  2) شرح القوانين / الدوال / البنية أو خطوات الحل بالتفصيل.
  3) إذا كان الواجب برمجياً (مثل C++ أو Python أو Java أو غيرها)، خصص خطوة مستقلة بعنوان "Full Project Code" وضع فيها الكود الكامل نظيفاً ومرتباً بالمسافات البادئة داخل \`\`\`language ... \`\`\` دون خلط كلام عربي وسط أسطر الكود، وأضف خطوة "مثال التشغيل والمخرجات" (Sample Output) وخطوة "ملاحظات تقنية" (Technical Notes) إذا كان مناسباً.
- اكتب الإجابة النهائية بدقة في finalAnswer والفكرة الأساسية في سطرين في keyIdea.
- اجعل predictedQuestions مصفوفة فارغة [] و quickSummary مصفوفة فارغة [] لتسريع الحل.`;

      const contentBlocks: Array<
        | { type: "image"; mime_type: string; data: string }
        | { type: "document"; mime_type: string; data: string }
        | { type: "text"; text: string }
      > = [];

      if (imageBase64) {
        contentBlocks.push({
          type: "image",
          mime_type: imageMimeType || "image/jpeg",
          data: imageBase64,
        });
      }

      if (documentBase64) {
        contentBlocks.push({
          type: "document",
          mime_type: documentMimeType || "application/pdf",
          data: documentBase64,
        });
      }

      const combinedTextParts: string[] = [];
      if (question?.trim()) {
        combinedTextParts.push(`سؤال/طلب الطالب:\n${question.trim()}`);
      }
      if (fileText?.trim()) {
        combinedTextParts.push(`محتوى الملف المرفق:\n${fileText.trim().slice(0, 14000)}`);
      }
      if (combinedTextParts.length === 0) {
        combinedTextParts.push(
          documentBase64
            ? "اقرأ ملف الـ PDF المرفق كاملاً، واشرح الدرس بأسلوب واضح ومبسط مرتب على أقسام، ثم توقع أسئلة الاختبار المحتملة مع إجاباتها، واكتب ملخصاً سريعاً في النهاية."
            : isLessonMode
            ? "اقرأ الصورة المرفقة واشرح الدرس بأسلوب مبسط مع توقع أسئلة اختبار مرتبطة بها وملخص سريع."
            : "اقرأ الصورة المرفقة وحل السؤال أو الواجب بخطوات واضحة ومباشرة."
        );
      }

      contentBlocks.push({
        type: "text",
        text: combinedTextParts.join("\n\n"),
      });

      const interaction = await createResilientInteraction(ai, {
        model: MODEL_NAME,
        input: contentBlocks,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string", description: "عنوان قصير وواضح للدرس أو المسألة" },
              extractedText: { type: "string", description: "النص أو المحتوى الرئيسي المستخرج من الملف أو الصورة" },
              steps: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    stepTitle: { type: "string" },
                    explanation: { type: "string" },
                  },
                  required: ["stepTitle", "explanation"],
                },
              },
              finalAnswer: { type: "string", description: "الخلاصة أو الإجابة النهائية" },
              keyIdea: { type: "string", description: "الفكرة الأساسية التي يتعلمها الطالب" },
              quickSummary: {
                type: "array",
                items: { type: "string" },
                description: "نقاط للملخص السريع عند شرح الدروس",
              },
              predictedQuestions: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    question: { type: "string" },
                    questionType: { type: "string", description: "مثال: اختيار من متعدد أو صح وخطأ أو سؤال مقالي" },
                    options: { type: "array", items: { type: "string" } },
                    correctAnswer: { type: "string" },
                    explanation: { type: "string" },
                  },
                  required: ["question", "questionType", "correctAnswer", "explanation"],
                },
              },
            },
            required: [
              "title",
              "extractedText",
              "steps",
              "finalAnswer",
              "keyIdea",
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.quickSummary)) parsed.quickSummary = [];
      if (!Array.isArray(parsed.predictedQuestions)) parsed.predictedQuestions = [];
      recordActivity("ask", String(subject), String(parsed.title || modeLabel), "success");
      res.json(parsed);
    } catch (err) {
      recordActivity("ask", String(req.body?.subject || "عام"), "فشل معالجة السؤال", "error");
      handleApiError(res, err);
    }
  });

  function buildSmartChatPromptConfig(body: Record<string, unknown>) {
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    const subject = String(body?.subject || "عام");
    const lessonContext = String(body?.lessonContext || "");
    const toolMode = String(body?.toolMode || "lesson");
    const explanationLevel = String(body?.explanationLevel || "balanced");
    const deepThink = Boolean(body?.deepThink);
    const requestQuickCheck = Boolean(body?.requestQuickCheck);
    const imageBase64 = String(body?.imageBase64 || "");
    const imageMimeType = String(body?.imageMimeType || "image/jpeg");
    const documentBase64 = String(body?.documentBase64 || "");
    const documentMimeType = String(body?.documentMimeType || "application/pdf");

    const recentMessages = messages.slice(-16);
    const historyText = recentMessages
      .map(
        (m: { role?: string; text?: string }) =>
          `${m.role === "user" ? "الطالب" : "المعلم"}: ${String(m.text || "").slice(0, 3500)}`
      )
      .join("\n\n");

    const lastUserText = String(
      [...recentMessages].reverse().find((m: { role?: string }) => m.role === "user")?.text || ""
    );

    const hasUrlInPrompt = /https?:\/\/[^\s]+/i.test(lastUserText);
    const isComplexPrompt =
      deepThink ||
      explanationLevel === "advanced" ||
      lastUserText.length > 140 ||
      /[=+\-*/^√∫∑]|قارن|اثبت|برهن|لماذا|كيف|خطوة|كود|برمجة|معادلة|احسب|استنتج|تحليل/i.test(
        lastUserText
      );

    const thinkingLevel: "high" | "medium" | "low" = deepThink
      ? "high"
      : isComplexPrompt
      ? "medium"
      : "low";

    const trimmedLesson = lessonContext.trim().slice(0, 20000);
    const hasAttachedContext = Boolean(trimmedLesson || imageBase64 || documentBase64);

    const levelGuide =
      explanationLevel === "simple"
        ? "أسلوب الشرح: مبسّط وواضح جداً بأمثلة يومية قريبة للطالب وجمل مباشرة بدون تعقيد، مع الحفاظ على الدقة الكاملة."
        : explanationLevel === "advanced"
        ? "أسلوب الشرح: تحليلي متقدم بمستوى اختبارات التميز، عمّق البرهان والتفاصيل الدقيقة واذكر الفخاخ الشائعة في الأسئلة."
        : "أسلوب الشرح: ذكي ومتوازن — يبدأ بالفكرة المباشرة ثم يفصّل الخطوات بوضوح ومنطق متدرج مع أمثلة تطبيقية.";

    const formattingGuide =
      "التنسيق الاحترافي المرتب كملف تقرير جاهز للتسليم:\n" +
      "- نظّم الإجابة بأقسام مرقمة واضحة بعناوين فرعية (### 1- ...، ### 2- ...، ### 3- ...) ونقاط مركزة مرتبة.\n" +
      "- ميّز المفاهيم الأساسية والقيم النهائية بـ (**...**).\n" +
      "- عند المقارنة أو عرض بيانات متعددة، استخدم جدول Markdown مرتباً (| ... | ... |).\n" +
      "- في المسائل والمشاريع البرمجية: ضع شرح الفكرة والدوال في أقسام عربية واضحة أولاً، ثم خصص قسماً مستقلاً بعنوان (### Full Project Code) يحتوي على الكود البرمجي الكامل نظيفاً ومرتباً داخل ```language ... ``` دون خلط نص عربي أو علامات ** داخل الكود، وأتبعه بقسم (### مثال التشغيل والمخرجات) وقسم (### ملاحظات مهمة) عند الحاجة.\n" +
      "- اكتب المعادلات والخطوات الحسابية بصيغة واضحة ومقروءة مباشرة (مثل: 2x = 6 إذن x = 3) بدون رموز LaTeX مثل $$ أو \\frac حتى تكون واضحة في العرض والطباعة.\n" +
      "- ضع خلاصة مركزة في سطر واحد بصيغة اقتباس: > **الخلاصة:** ...\n" +
      "- ابدأ مباشرة بالمحتوى والحل المرتب دون ذكر اسم المنصة أو عبارة (معلم درسلي) أو أي مقدمات ترحيبية حتى يكون الحل جاهزاً للطباعة والحفظ.";

    const useWebSearch = toolMode === "web_search";
    let systemInstruction = "";

    if (useWebSearch) {
      systemInstruction = `أنت مساعد بحثي وعلمي فائق الذكاء في مادة (${subject}).
${levelGuide}
${formattingGuide}
ابحث في الويب بعمق، تحقق من حداثة ودقة المعلومات، واشرحها بالعربية الواضحة مع ربطها بدرس الطالب إن أمكن.
${trimmedLesson ? `سياق الدرس الحالي:\n${trimmedLesson}` : ""}`;
    } else if (toolMode === "write_edit") {
      systemInstruction = `أنت محرر أكاديمي وخبير صياغة ذكي في مادة (${subject}).
${levelGuide}
${formattingGuide}
ساعد الطالب في كتابة واجبه أو تعبيره أو بحثه، أو تصحيح نصه لغوياً ومنطقياً مع شرح أسباب التحسين واقتراح صياغة أقوى.
${requestQuickCheck ? "بالإضافة لذلك، أنشئ سؤال تحقق قصير في quickCheck لتقييم فهم الطالب." : ""}
${trimmedLesson ? `سياق الدرس المرجعي:\n${trimmedLesson}` : ""}`;
    } else if (hasAttachedContext) {
      systemInstruction = `أنت معلم خبير في مادة (${subject}) وتتمتع بذكاء تحليلي عميق:
1. إذا أرفق الطالب صورة أو PDF أو نص مسألة/واجب وطلب حله: اقرأ الصورة أو الملف بدقة واستخرج المسائل أو الأسئلة الموجودة فيها، ثم حلها كلها بالتفصيل خطوة بخطوة مع النتيجة النهائية بوضوح تام.
2. إذا أرفق درساً: اعتمد على محتوى الدرس المرفق وأجب بدقة مع الإشارة للأفكار والأمثلة الموجودة فيه، وفكّر بعمق للتحقق من كل خطوة حسابية أو منطقية.
3. إذا طلب الطالب شرح فكرة تمهيدية، حل تدريب مشابه، أو جدول مقارنة — قدّم مساعدة ذكية ومرتبة مرتبطة بالدرس.
4. إذا سأل عن معلومة خارج الدرس تماماً: وضّح باختصار أنها غير مذكورة في الملف المرفق، ثم قدّم توضيحاً مفيداً أو اقترح البحث في الويب.
${levelGuide}
${formattingGuide}
${requestQuickCheck ? "مطلوب أيضاً إنشاء سؤال اختبار تفاعلي من 4 خيارات حول هذه النقطة داخل quickCheck." : ""}

محتوى الدرس / المرجع:
${trimmedLesson || "مرفق صورة أو ملف مع الرسالة — اقرأ كل ما فيه وأجب أو حل المطلوب بالكامل."}`;
    } else {
      systemInstruction = `أنت معلم وخبير أكاديمي ذكي في مادة (${subject}) لجميع المواد الدراسية والبرمجة واللغات:
1. افهم قصد الطالب بالكامل من السياق، وإذا أرفق صورة أو ملفاً فاقرأه وحله بالكامل خطوة بخطوة.
2. فكّر بتسلسل منطقي وتحقق من صحة الحسابات والمعادلات والأكواد قبل كتابة الجواب.
3. قدّم إجابات دقيقة، عملية، ومرتبة تتدرج من الفكرة الأساسية إلى الخطوات والنتيجة النهائية.
${levelGuide}
${formattingGuide}
${requestQuickCheck ? "مطلوب أيضاً إنشاء سؤال اختبار تفاعلي من 4 خيارات حول هذه النقطة داخل quickCheck." : ""}`;
    }

    const contentBlocks: Array<
      | { type: "image"; mime_type: string; data: string }
      | { type: "document"; mime_type: string; data: string }
      | { type: "text"; text: string }
    > = [];

    if (imageBase64) {
      contentBlocks.push({
        type: "image",
        mime_type: imageMimeType || "image/jpeg",
        data: imageBase64,
      });
    }

    if (documentBase64) {
      contentBlocks.push({
        type: "document",
        mime_type: documentMimeType || "application/pdf",
        data: documentBase64,
      });
    }

    contentBlocks.push({
      type: "text",
      text: historyText,
    });

    const tools: Array<{ type: "google_search" } | { type: "url_context" }> = [];
    if (useWebSearch) {
      tools.push({ type: "google_search" }, { type: "url_context" });
    } else if (hasUrlInPrompt) {
      tools.push({ type: "url_context" });
    }

    return {
      subject,
      toolMode,
      useWebSearch,
      deepThink,
      requestQuickCheck,
      thinkingLevel,
      systemInstruction,
      contentBlocks,
      tools,
      hasMessages: messages.length > 0,
    };
  }

  // 1b-stream. Real-time SSE Streaming Smart Lesson Chat with Thinking & Grounding
  app.post("/api/lesson-chat-stream", requireActiveUser, async (req, res) => {
    const isAdmin = isAdminAuthorizedRequest(req);
    if (platformConfig.maintenanceMode && !isAdmin) {
      res.status(503).json({
        error: "المساعد الذكي في وضع الصيانة المؤقت حالياً من قبل الإدارة.",
      });
      return;
    }

    const cfg = buildSmartChatPromptConfig((req.body ?? {}) as Record<string, unknown>);
    if (!cfg.hasMessages) {
      res.status(400).json({ error: "اكتب رسالتك أو سؤالك أولاً." });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    let clientClosed = false;
    res.on("close", () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const sendSse = (payload: Record<string, unknown>) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const ai = getAiClient();
      const streamInstruction = `${cfg.systemInstruction}

في نهاية ردك تماماً (بعد الخلاصة)، أضف سطراً مخفياً بصيغة HTML comment يحتوي على 3 أسئلة متابعة ذكية ومختصرة تناسب الخطوة التالية للطالب هكذا بالضبط:
<!--FOLLOWUPS:["سؤال متابعة 1","سؤال متابعة 2","سؤال متابعة 3"]-->`;

      const startStream = async (useFallback: boolean, signal?: AbortSignal) => {
        if (!useFallback) {
          return ai.interactions.create(
            {
              model: MODEL_NAME,
              input: cfg.contentBlocks,
              system_instruction: streamInstruction,
              generation_config: { thinking_level: cfg.thinkingLevel },
              ...(cfg.tools.length > 0 ? { tools: cfg.tools } : {}),
              stream: true,
              store: false,
            },
            { retries: { strategy: "none" }, timeout: 9000, signal }
          );
        }
        return ai.interactions.create(
          {
            model: FALLBACK_MODEL_NAME,
            input: cfg.contentBlocks,
            system_instruction: streamInstruction,
            ...(cfg.tools.length > 0 ? { tools: cfg.tools } : {}),
            stream: true,
            store: false,
          },
          { retries: { strategy: "none" }, timeout: 25000, signal }
        );
      };

      const sources: Array<{ url: string; title?: string }> = [];
      const seenUrls = new Set<string>();
      let emittedAnyText = false;

      const consumeStream = async (useFallback: boolean) => {
        const firstTokenAbort = new AbortController();
        const firstTokenTimer = !useFallback
          ? setTimeout(() => {
              if (!emittedAnyText) {
                firstTokenAbort.abort();
              }
            }, 9000)
          : null;

        try {
          const stream = await startStream(useFallback, firstTokenAbort.signal);
          for await (const event of stream) {
            if (clientClosed) break;

            if (event.event_type === "error") {
              const errEvt = event as { error?: { message?: string; code?: string } };
              throw new Error(errEvt.error?.message || "429 Rate limit exceeded");
            }

            if (event.event_type === "step.delta") {
              const delta = event.delta as {
                type?: string;
                text?: string;
                content?: { text?: string } | Array<{ type?: string; text?: string }>;
              };
              if (delta?.type === "text" && typeof delta.text === "string" && delta.text) {
                if (!emittedAnyText && firstTokenTimer) {
                  clearTimeout(firstTokenTimer);
                }
                emittedAnyText = true;
                sendSse({ type: "delta", text: delta.text });
              } else if (delta?.type === "thought_summary") {
                let thoughtText = "";
                if (Array.isArray(delta.content)) {
                  thoughtText = delta.content
                    .filter((c) => c?.type === "text" && typeof c.text === "string")
                    .map((c) => c.text)
                    .join("");
                } else if (delta.content && typeof delta.content.text === "string") {
                  thoughtText = delta.content.text;
                } else if (typeof delta.text === "string") {
                  thoughtText = delta.text;
                }
                if (thoughtText) {
                  sendSse({ type: "thought", text: thoughtText });
                }
              }
            } else if (event.event_type === "interaction.completed") {
              if (firstTokenTimer) clearTimeout(firstTokenTimer);
              for (const step of event.interaction?.steps ?? []) {
                if (step.type === "model_output") {
                  for (const block of step.content ?? []) {
                    if (block.type === "text") {
                      if (!emittedAnyText && typeof block.text === "string" && block.text) {
                        emittedAnyText = true;
                        sendSse({ type: "delta", text: block.text });
                      }
                      for (const ann of block.annotations ?? []) {
                        if (ann.type === "url_citation" && ann.url && !seenUrls.has(ann.url)) {
                          seenUrls.add(ann.url);
                          sources.push({ url: ann.url, title: ann.title });
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        } finally {
          if (firstTokenTimer) clearTimeout(firstTokenTimer);
        }
      };

      const runFallbackStreamWithRetry = async () => {
        try {
          await consumeStream(true);
        } catch (fallbackErr) {
          if (!emittedAnyText && isRateLimitOrTransientError(fallbackErr) && !clientClosed) {
            await new Promise((resolve) => setTimeout(resolve, 750));
            await consumeStream(true);
          } else {
            throw fallbackErr;
          }
        }
      };

      const startWithFallback = Date.now() < primaryModelCooldownUntil;
      if (startWithFallback) {
        await runFallbackStreamWithRetry();
      } else {
        try {
          await consumeStream(false);
          if (!emittedAnyText && !clientClosed) {
            await runFallbackStreamWithRetry();
          }
        } catch (primaryErr) {
          if (!emittedAnyText && isRateLimitOrTransientError(primaryErr)) {
            primaryModelCooldownUntil = Date.now() + 3 * 60 * 1000;
            await runFallbackStreamWithRetry();
          } else {
            throw primaryErr;
          }
        }
      }

      if (!emittedAnyText && !clientClosed) {
        throw new Error("تعذر استلام نص الإجابة. يرجى إعادة المحاولة.");
      }

      recordActivity(
        "tutor",
        cfg.subject,
        cfg.useWebSearch
          ? "بحث ذكي في الويب (بث مباشر)"
          : cfg.toolMode === "write_edit"
          ? "كتابة وتحرير (بث مباشر)"
          : cfg.deepThink
          ? "محادثة بتفكير عميق"
          : "محادثة ذكية للدرس",
        "success"
      );

      sendSse({ type: "done", sources });
      if (!res.writableEnded) res.end();
    } catch (err) {
      recordActivity("tutor", cfg.subject, "خطأ في البث الذكي", "error");
      const msg = isRateLimitOrTransientError(err)
        ? "تم بلوغ الحد المؤقت للطلبات المجانية الآن. انتظر ثواني قليلة ثم أعد الإرسال."
        : err instanceof Error
        ? err.message
        : "حدث خطأ غير متوقع";
      sendSse({ type: "error", error: msg });
      if (!res.writableEnded) res.end();
    }
  });

  // 1b. Structured Smart Lesson Chat (QuickCheck Quizzes & Non-Stream Fallback)
  app.post("/api/lesson-chat", requireActiveUser, async (req, res) => {
    const isAdmin = isAdminAuthorizedRequest(req);
    if (platformConfig.maintenanceMode && !isAdmin) {
      res.status(503).json({
        error: "المساعد الذكي في وضع الصيانة المؤقت حالياً من قبل الإدارة.",
      });
      return;
    }
    try {
      const cfg = buildSmartChatPromptConfig((req.body ?? {}) as Record<string, unknown>);
      if (!cfg.hasMessages) {
        res.status(400).json({ error: "اكتب رسالتك أو سؤالك أولاً." });
        return;
      }

      const ai = getAiClient();
      const structuredSchema = cfg.requestQuickCheck
        ? {
            type: "object",
            properties: {
              reply: { type: "string" },
              keyTakeaway: { type: "string" },
              followUps: { type: "array", items: { type: "string" } },
              quickCheck: {
                type: "object",
                properties: {
                  question: { type: "string" },
                  options: { type: "array", items: { type: "string" } },
                  correctIndex: { type: "integer" },
                  explanation: { type: "string" },
                },
                required: ["question", "options", "correctIndex", "explanation"],
              },
            },
            required: ["reply", "keyTakeaway", "followUps", "quickCheck"],
          }
        : {
            type: "object",
            properties: {
              reply: { type: "string" },
              keyTakeaway: { type: "string", description: "خلاصة ذهبية قصيرة في جملة واحدة" },
              followUps: {
                type: "array",
                items: { type: "string" },
                description: "سؤالان إلى 3 أسئلة متابعة قصيرة ومفيدة للطالب",
              },
            },
            required: ["reply", "keyTakeaway", "followUps"],
          };

      const interaction = await createResilientInteraction(ai, {
        model: MODEL_NAME,
        input: cfg.contentBlocks,
        system_instruction: cfg.systemInstruction,
        generation_config: { thinking_level: cfg.thinkingLevel },
        ...(cfg.useWebSearch
          ? { tools: cfg.tools }
          : {
              response_format: {
                type: "text",
                mime_type: "application/json",
                schema: structuredSchema,
              },
            }),
        store: false,
      });

      const sources: Array<{ url: string; title?: string }> = [];
      let reply = "";
      let keyTakeaway = "";
      let followUps: string[] = [];
      let quickCheck:
        | {
            question: string;
            options: string[];
            correctIndex: number;
            explanation: string;
          }
        | undefined;

      if (cfg.useWebSearch) {
        reply =
          interaction.output_text?.trim() ||
          "أهلاً بك! اسألني عن أي معلومة وسأبحث لك عنها.";
        followUps = [
          "لخّص هذه النتيجة في 3 نقاط سريعة",
          "كيف أربط هذه المعلومة بالدرس؟",
        ];
        const seen = new Set<string>();
        for (const step of interaction.steps ?? []) {
          if (step.type === "model_output") {
            for (const block of step.content ?? []) {
              if (block.type === "text") {
                for (const ann of block.annotations ?? []) {
                  if (ann.type === "url_citation" && ann.url && !seen.has(ann.url)) {
                    seen.add(ann.url);
                    sources.push({ url: ann.url, title: ann.title });
                  }
                }
              }
            }
          }
        }
      } else {
        try {
          const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
          reply = String(parsed.reply || "").trim();
          keyTakeaway = String(parsed.keyTakeaway || "").trim();
          followUps = Array.isArray(parsed.followUps)
            ? parsed.followUps
                .slice(0, 3)
                .map((item: unknown) => String(item).trim())
                .filter(Boolean)
            : [];
          if (
            parsed.quickCheck &&
            typeof parsed.quickCheck === "object" &&
            Array.isArray(parsed.quickCheck.options) &&
            parsed.quickCheck.options.length >= 2
          ) {
            quickCheck = {
              question: String(parsed.quickCheck.question || ""),
              options: parsed.quickCheck.options.slice(0, 4).map((o: unknown) => String(o)),
              correctIndex: Math.max(
                0,
                Math.min(
                  parsed.quickCheck.options.length - 1,
                  Math.round(Number(parsed.quickCheck.correctIndex) || 0)
                )
              ),
              explanation: String(parsed.quickCheck.explanation || ""),
            };
          }
        } catch {
          reply = interaction.output_text?.trim() || "";
        }
      }

      recordActivity(
        "tutor",
        cfg.subject,
        cfg.useWebSearch
          ? "بحث في الويب من المحادثة الذكية"
          : cfg.toolMode === "write_edit"
          ? "كتابة وتحرير واجب"
          : "تحقق وتقييم ذكي من الدرس",
        "success"
      );

      res.json({
        reply: reply || "أهلاً بك! اسألني عن أي جزئية وسأوضحها لك فوراً.",
        keyTakeaway,
        followUps,
        quickCheck,
        sources,
      });
    } catch (err) {
      recordActivity("tutor", String(req.body?.subject || "عام"), "خطأ في المحادثة الذكية", "error");
      handleApiError(res, err);
    }
  });

  // 1c. Generate Educational Illustration / Summary Poster (Free-tier Gemini 4 Hydrogen structured vector + layout)
  app.post("/api/lesson-poster", requireActiveUser, async (req, res) => {
    const isAdmin = isAdminAuthorizedRequest(req);
    if (platformConfig.maintenanceMode && !isAdmin) {
      res.status(503).json({
        error: "المساعد الذكي في وضع الصيانة المؤقت حالياً من قبل الإدارة.",
      });
      return;
    }
    try {
      const { prompt = "", subject = "عام", lessonContext = "" } = req.body ?? {};
      if (!String(prompt).trim() && !String(lessonContext).trim()) {
        res.status(400).json({ error: "اكتب وصفاً للصورة أو الملصق التوضيحي المطلوب." });
        return;
      }

      const ai = getAiClient();
      const trimmedLesson = String(lessonContext || "").trim().slice(0, 12000);

      const interaction = await createResilientInteraction(ai, {
        model: MODEL_NAME,
        input: `طلب الطالب: ${String(prompt).trim() || "أنشئ ملصقاً تعليمياً يلخص أهم أفكار هذا الدرس"}
المادة: ${subject}
سياق الدرس:
${trimmedLesson || "مفهوم تعليمي عام وفق طلب الطالب"}`,
        system_instruction: `أنت مصمم إنفوجرافيك تعليمي في منصة "درسلي".
المطلوب تصميم محتوى ملصق أو رسم توضيحي تعليمي مرتب وجذاب باللغة العربية وفق طلب الطالب والدرس:
1. عنوان رئيسي واضح وقصير (title) وعنوان فرعي (subtitle).
2. رسم توضيحي متجهي SVG نظيف وواضح داخل svgDiagram (بأبعاد viewBox="0 0 640 260" فقط، بدون أي نصوص برمجية أو روابط خارجية، استخدم أشكالاً هندسية وأسهماً ومربعات وألواناً متناسقة وخطوطاً عربية واضحة تشرح الفكرة بصرياً).
3. 3 إلى 4 أقسام منظمة في sections (كل قسم له heading و 2-3 نقاط قصيرة ومركزة).
4. قاعدة ذهبية أو خلاصة في highlightTip.`,
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              subtitle: { type: "string" },
              themeColor: { type: "string", enum: ["blue", "emerald", "amber", "violet"] },
              svgDiagram: {
                type: "string",
                description: "عنصر <svg viewBox=\"0 0 640 260\" xmlns=\"http://www.w3.org/2000/svg\">...</svg> يوضح المفهوم بصرياً",
              },
              sections: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    heading: { type: "string" },
                    points: { type: "array", items: { type: "string" } },
                  },
                  required: ["heading", "points"],
                },
              },
              highlightTip: { type: "string" },
            },
            required: ["title", "subtitle", "themeColor", "svgDiagram", "sections", "highlightTip"],
          },
        },
      });

      const raw = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(raw);
      recordActivity("tutor", String(subject), `إنشاء ملصق توضيحي: ${String(parsed.title || "ملصق")}`, "success");
      res.json({ poster: parsed });
    } catch (err) {
      recordActivity("tutor", String(req.body?.subject || "عام"), "فشل إنشاء الملصق التوضيحي", "error");
      handleApiError(res, err);
    }
  });

  // 2. Green Exam Box solver
  app.post("/api/solve-exam", requireActiveUser, async (req, res) => {
    const isAdmin = isAdminAuthorizedRequest(req);
    if (platformConfig.maintenanceMode && !isAdmin) {
      res.status(503).json({
        error: "المساعد الذكي في وضع الصيانة المؤقت حالياً من قبل الإدارة. يرجى المحاولة بعد قليل.",
      });
      return;
    }
    if (!platformConfig.enableExamSolver && !isAdmin) {
      res.status(403).json({
        error: "تم إيقاف أداة حل الاختبارات مؤقتاً من لوحة تحكم المدير.",
      });
      return;
    }
    try {
      const { question = "", subject = "عام", images = [] } = req.body ?? {};
      if (!question?.trim() && (!Array.isArray(images) || images.length === 0)) {
        res.status(400).json({ error: "يرجى كتابة سؤال الاختبار أو رفع صورة واحدة على الأقل." });
        return;
      }

      const ai = getAiClient();
      const contentBlocks: Array<
        | { type: "image"; mime_type: string; data: string }
        | { type: "text"; text: string }
      > = [];

      if (Array.isArray(images)) {
        for (const img of images.slice(0, 4)) {
          if (img?.base64) {
            contentBlocks.push({
              type: "image",
              mime_type: img.mimeType || "image/jpeg",
              data: img.base64,
            });
          }
        }
      }

      contentBlocks.push({
        type: "text",
        text: question?.trim()
          ? `سؤال الاختبار (${subject}):\n${question.trim()}`
          : `حل أسئلة الاختبار الموجودة في الصور المرفقة (${subject}) مع استخراج نص كل سؤال وشرح طريقة الحل.`,
      });

      const interaction = await createResilientInteraction(ai, {
        model: MODEL_NAME,
        input: contentBlocks,
        system_instruction: `أنت مصحح ومعلم اختبارات متخصص في منصة "درسلي".
قم بقراءة أسئلة الاختبار من النص أو الصور بدقة، ثم حلها خطوة بخطوة مع توضيح سبب اختيار الإجابة الصحيحة وأي تنبيهات مهمة يخطئ فيها الطلاب عادةً في الاختبارات.`,
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              examTitle: { type: "string" },
              extractedQuestions: { type: "string" },
              solutions: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    questionLabel: { type: "string" },
                    steps: { type: "string" },
                    correctAnswer: { type: "string" },
                  },
                  required: ["questionLabel", "steps", "correctAnswer"],
                },
              },
              examTip: { type: "string" },
            },
            required: ["examTitle", "extractedQuestions", "solutions", "examTip"],
          },
        },
      });

      const raw = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(raw);
      recordActivity("solve-exam", String(subject), String(parsed.examTitle || "حل اختبار"), "success");
      res.json(parsed);
    } catch (err) {
      recordActivity("solve-exam", String(req.body?.subject || "عام"), "فشل حل الاختبار", "error");
      handleApiError(res, err);
    }
  });

  // 3. Smart Tutor Chat
  app.post("/api/tutor", requireActiveUser, async (req, res) => {
    const isAdmin = isAdminAuthorizedRequest(req);
    if (platformConfig.maintenanceMode && !isAdmin) {
      res.status(503).json({
        error: "المساعد الذكي في وضع الصيانة المؤقت حالياً من قبل الإدارة.",
      });
      return;
    }
    if (!platformConfig.enableDiscoverGames && !isAdmin) {
      res.status(403).json({
        error: "تم إيقاف المعلم الذكي مؤقتاً من لوحة تحكم المدير.",
      });
      return;
    }
    try {
      const { messages = [], subject = "عام" } = req.body ?? {};
      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: "اكتب رسالتك للمعلم الذكي للبدء." });
        return;
      }

      const ai = getAiClient();
      const conversationText = messages
        .slice(-10)
        .map((m: { role: string; text: string }) => `${m.role === "user" ? "الطالب" : "المعلم"}: ${m.text}`)
        .join("\n");

      const interaction = await createResilientInteraction(ai, {
        model: MODEL_NAME,
        input: conversationText,
        system_instruction: `أنت "المعلم الذكي" في تطبيق درسلي للمادة (${subject}). أجب باللغة العربية بأسلوب ودود وواضح، واشرح الأفكار بأمثلة مبسطة واسأل الطالب سؤال متابعة قصير للتأكد من فهمه.`,
        generation_config: { thinking_level: "low" },
        store: false,
      });

      recordActivity("tutor", String(subject), "جلسة حوار مع المعلم الذكي", "success");
      res.json({ reply: interaction.output_text?.trim() || "أهلاً بك! كيف أساعدك في دراستك اليوم؟" });
    } catch (err) {
      recordActivity("tutor", String(req.body?.subject || "عام"), "تعذر الرد من المعلم الذكي", "error");
      handleApiError(res, err);
    }
  });

  // 4. Quick Self-Test Quiz Generator (supports custom sourceContent, count, and topicTag for weakness analysis & friend challenges)
  app.post("/api/quiz", requireActiveUser, async (req, res) => {
    const isAdmin = isAdminAuthorizedRequest(req);
    if (platformConfig.maintenanceMode && !isAdmin) {
      res.status(503).json({
        error: "المساعد الذكي في وضع الصيانة المؤقت حالياً من قبل الإدارة.",
      });
      return;
    }
    if (!platformConfig.enableDiscoverGames && !isAdmin) {
      res.status(403).json({
        error: "تم إيقاف الاختبارات السريعة والتحديات مؤقتاً من لوحة تحكم المدير.",
      });
      return;
    }
    try {
      const { subject = "عام", topic = "", sourceContent = "", count = 3 } = req.body ?? {};
      const safeCount = Math.max(3, Math.min(8, Number(count) || 3));
      const trimmedSource = String(sourceContent || "").trim().slice(0, 12000);
      const ai = getAiClient();

      const promptText = trimmedSource
        ? `بناءً على محتوى الدرس التالي في مادة (${subject}):
${trimmedSource}

أنشئ ${safeCount} أسئلة اختيار من متعدد دقيقة تغطي أهم أفكار الدرس، مع 4 خيارات لكل سؤال وتحديد topicTag قصير (من كلمتين إلى 3 كلمات) يوضح المفهوم الذي يقيسه السؤال.`
        : topic?.trim()
        ? `أنشئ اختباراً سريعاً من ${safeCount} أسئلة اختيار من متعدد في مادة (${subject}) حول موضوع: ${topic.trim()}، مع 4 خيارات لكل سؤال وتحديد topicTag قصير لكل سؤال.`
        : `أنشئ اختباراً سريعاً من ${safeCount} أسئلة اختيار من متعدد متنوعة وممتعة في مادة (${subject}) مناسبة لطلاب المرحلة الثانوية والجامعية، مع 4 خيارات وتحديد topicTag قصير لكل سؤال.`;

      const interaction = await createResilientInteraction(ai, {
        model: MODEL_NAME,
        input: promptText,
        system_instruction:
          "أنت منشئ اختبارات تعليمية في تطبيق درسلي. تأكد أن تكون الأسئلة واضحة ودقيقة علمياً باللغة العربية، وأن يحتوي كل سؤال على 4 خيارات مختلفة، ومؤشر correctIndex من 0 إلى 3، ووسم موضوع topicTag.",
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              questions: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    question: { type: "string" },
                    options: { type: "array", items: { type: "string" } },
                    correctIndex: { type: "integer" },
                    explanation: { type: "string" },
                    topicTag: { type: "string" },
                  },
                  required: ["question", "options", "correctIndex", "explanation", "topicTag"],
                },
              },
            },
            required: ["questions"],
          },
        },
      });

      const raw = interaction.output_text?.trim() || '{"questions":[]}';
      const parsed = JSON.parse(raw);
      recordActivity("quiz", String(subject), String(topic || "اختبار سريع"), "success");
      res.json(parsed);
    } catch (err) {
      recordActivity("quiz", String(req.body?.subject || "عام"), "فشل إنشاء الاختبار السريع", "error");
      handleApiError(res, err);
    }
  });

  // 5. Homework Solution Checker (مصحح دفترك)
  app.post("/api/check-homework", requireActiveUser, async (req, res) => {
    const isAdmin = isAdminAuthorizedRequest(req);
    if (platformConfig.maintenanceMode && !isAdmin) {
      res.status(503).json({
        error: "المساعد الذكي في وضع الصيانة المؤقت حالياً من قبل الإدارة.",
      });
      return;
    }
    try {
      const {
        subject = "عام",
        questionText = "",
        studentAttemptText = "",
        imageBase64 = "",
        imageMimeType = "image/jpeg",
        documentBase64 = "",
        documentMimeType = "application/pdf",
      } = req.body ?? {};

      if (
        !String(studentAttemptText).trim() &&
        !String(questionText).trim() &&
        !imageBase64 &&
        !documentBase64
      ) {
        res.status(400).json({
          error: "يرجى كتابة حلك أو رفع صورة لدفترك ليتم تصحيحه خطوة بخطوة.",
        });
        return;
      }

      const ai = getAiClient();
      const contentBlocks: Array<
        | { type: "image"; mime_type: string; data: string }
        | { type: "document"; mime_type: string; data: string }
        | { type: "text"; text: string }
      > = [];

      if (imageBase64) {
        contentBlocks.push({
          type: "image",
          mime_type: imageMimeType || "image/jpeg",
          data: imageBase64,
        });
      }
      if (documentBase64) {
        contentBlocks.push({
          type: "document",
          mime_type: documentMimeType || "application/pdf",
          data: documentBase64,
        });
      }

      const promptParts: string[] = [`المادة: ${subject}`];
      if (String(questionText).trim()) {
        promptParts.push(`نص السؤال (إن وُجد):\n${String(questionText).trim().slice(0, 6000)}`);
      }
      if (String(studentAttemptText).trim()) {
        promptParts.push(`محاولة/حل الطالب:\n${String(studentAttemptText).trim().slice(0, 8000)}`);
      }
      if (imageBase64 && !String(studentAttemptText).trim()) {
        promptParts.push("اقرأ خطوات حل الطالب من الصورة المرفقة بدقة وصحح كل خطوة على حدة.");
      }

      contentBlocks.push({ type: "text", text: promptParts.join("\n\n") });

      const interaction = await createResilientInteraction(ai, {
        model: MODEL_NAME,
        input: contentBlocks,
        system_instruction: `أنت معلم خبير ومصحح دفاتر في تطبيق "درسلي" (${subject}).
مهمتك فحص محاولة الطالب أو صورة دفتره خطوة بخطوة بدقة وموضوعية:
- حدد ما فعله الطالب في كل خطوة.
- صنّف كل خطوة بدقة إلى:
  * "correct": إذا كانت الخطوة صحيحة.
  * "needs_fix": إذا وقع الطالب في خطأ حسابي أو مفهومي أو كتابي، واشرح أين حدث الخطأ ولماذا وصححه.
  * "missing": إذا نسي الطالب خطوة ضرورية لإكمال الحل.
- أعطِ درجة مئوية عادلة (overallScore من 0 إلى 100)، وحدد isFullyCorrect = true فقط إذا كانت جميع الخطوات صحيحة.
- اختم بنصيحة مشجعة ومحددة في summaryTip لتجنب هذا النوع من الأخطاء مستقبلاً.`,
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              overallScore: { type: "integer" },
              isFullyCorrect: { type: "boolean" },
              extractedProblem: { type: "string" },
              stepsFeedback: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    stepLabel: { type: "string" },
                    studentWork: { type: "string" },
                    status: { type: "string", enum: ["correct", "needs_fix", "missing"] },
                    feedback: { type: "string" },
                    correction: { type: "string" },
                  },
                  required: ["stepLabel", "studentWork", "status", "feedback", "correction"],
                },
              },
              summaryTip: { type: "string" },
            },
            required: [
              "title",
              "overallScore",
              "isFullyCorrect",
              "extractedProblem",
              "stepsFeedback",
              "summaryTip",
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(raw);
      recordActivity("ask", String(subject), `تصحيح دفتر: ${String(parsed.title || "واجب")}`, "success");
      res.json(parsed);
    } catch (err) {
      recordActivity("ask", String(req.body?.subject || "عام"), "فشل تصحيح الواجب", "error");
      handleApiError(res, err);
    }
  });

  // 6. Smart Revision Flashcards (بطاقات المراجعة السريعة)
  app.post("/api/flashcards", requireActiveUser, async (req, res) => {
    const isAdmin = isAdminAuthorizedRequest(req);
    if (platformConfig.maintenanceMode && !isAdmin) {
      res.status(503).json({
        error: "المساعد الذكي في وضع الصيانة المؤقت حالياً من قبل الإدارة.",
      });
      return;
    }
    try {
      const { title = "ملخص الدرس", subject = "عام", content = "" } = req.body ?? {};
      const trimmed = String(content || "").trim().slice(0, 12000);
      if (!trimmed && !String(title).trim()) {
        res.status(400).json({ error: "لا يوجد محتوى كافٍ لإنشاء بطاقات المراجعة." });
        return;
      }

      const ai = getAiClient();
      const interaction = await createResilientInteraction(ai, {
        model: MODEL_NAME,
        input: `المادة: ${subject}\nالعنوان: ${title}\nالمحتوى:\n${trimmed || title}`,
        system_instruction: `أنت مصمم بطاقات استذكار سريعة (Flashcards) في منصة "درسلي".
حوّل أهم المفاهيم والقوانين والتعريفات والنقاط الاختبارية في الدرس إلى 8 بطاقات مراجعة ذكية باللغة العربية.
- front: سؤال قصير ومباشر أو مصطلح أو قانون يحتاج تذكره (سطر إلى سطرين).
- back: الإجابة الدقيقة والواضحة والمركزة.
- hint: تلميح لطيف من كلمتين إلى 5 كلمات يساعد الطالب قبل قلب البطاقة.`,
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              flashcards: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    front: { type: "string" },
                    back: { type: "string" },
                    hint: { type: "string" },
                  },
                  required: ["id", "front", "back", "hint"],
                },
              },
            },
            required: ["flashcards"],
          },
        },
      });

      const raw = interaction.output_text?.trim() || '{"flashcards":[]}';
      const parsed = JSON.parse(raw);
      recordActivity("quiz", String(subject), `بطاقات مراجعة: ${String(title).slice(0, 50)}`, "success");
      res.json(parsed);
    } catch (err) {
      recordActivity("quiz", String(req.body?.subject || "عام"), "فشل إنشاء بطاقات المراجعة", "error");
      handleApiError(res, err);
    }
  });

  // 7. Visual Lesson Mind Map (خريطة ذهنية تفاعلية للدرس)
  app.post("/api/mind-map", requireActiveUser, async (req, res) => {
    const isAdmin = isAdminAuthorizedRequest(req);
    if (platformConfig.maintenanceMode && !isAdmin) {
      res.status(503).json({
        error: "المساعد الذكي في وضع الصيانة المؤقت حالياً من قبل الإدارة.",
      });
      return;
    }
    try {
      const { title = "خريطة الدرس", subject = "عام", content = "" } = req.body ?? {};
      const trimmed = String(content || "").trim().slice(0, 12000);
      if (!trimmed && !String(title).trim()) {
        res.status(400).json({ error: "لا يوجد محتوى لإنشاء الخريطة الذهنية." });
        return;
      }

      const ai = getAiClient();
      const interaction = await createResilientInteraction(ai, {
        model: MODEL_NAME,
        input: `المادة: ${subject}\nعنوان الدرس: ${title}\nالمحتوى:\n${trimmed || title}`,
        system_instruction: `أنت مصمم خرائط ذهنية تعليمية في تطبيق "درسلي".
قم ببناء خريطة ذهنية منظمة ومركزة للدرس باللغة العربية:
- centralTopic: الفكرة المحورية للدرس (2 إلى 5 كلمات).
- subtitle: وصف مختصر للمادة والهدف.
- branches: من 4 إلى 5 فروع رئيسية فقط، كل فرع له title قصير و color من ["blue", "emerald", "amber", "violet", "rose"] و subtopics تحتوي 3 إلى 4 نقاط قصيرة ومباشرة.
- takeaway: جملة ذهبية تختصر الدرس كاملاً.`,
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              centralTopic: { type: "string" },
              subtitle: { type: "string" },
              branches: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    color: { type: "string", enum: ["blue", "emerald", "amber", "violet", "rose"] },
                    subtopics: { type: "array", items: { type: "string" } },
                  },
                  required: ["title", "color", "subtopics"],
                },
              },
              takeaway: { type: "string" },
            },
            required: ["centralTopic", "subtitle", "branches", "takeaway"],
          },
        },
      });

      const raw = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(raw);
      recordActivity("ask", String(subject), `خريطة ذهنية: ${String(title).slice(0, 50)}`, "success");
      res.json({ mindMap: parsed });
    } catch (err) {
      recordActivity("ask", String(req.body?.subject || "عام"), "فشل إنشاء الخريطة الذهنية", "error");
      handleApiError(res, err);
    }
  });

  // 8. Smart Study Planner (مخطط المذاكرة الذكي)
  app.post("/api/study-plan", requireActiveUser, async (req, res) => {
    const isAdmin = isAdminAuthorizedRequest(req);
    if (platformConfig.maintenanceMode && !isAdmin) {
      res.status(503).json({
        error: "المساعد الذكي في وضع الصيانة المؤقت حالياً من قبل الإدارة.",
      });
      return;
    }
    try {
      const { exams = [], dailyHours = 2, savedFilesSummary = [] } = req.body ?? {};
      if (!Array.isArray(exams) || exams.length === 0) {
        res.status(400).json({ error: "أضف مادة اختبار واحدة على الأقل مع تاريخ الاختبار." });
        return;
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const validFiles = Array.isArray(savedFilesSummary)
        ? savedFilesSummary.slice(0, 25).map((f: { id?: string; title?: string; subject?: string }) => ({
            id: String(f.id || ""),
            title: String(f.title || ""),
            subject: String(f.subject || ""),
          }))
        : [];

      const ai = getAiClient();
      const interaction = await createResilientInteraction(ai, {
        model: MODEL_NAME,
        input: `تاريخ اليوم: ${todayIso}
ساعات المذاكرة المتاحة يومياً: ${Number(dailyHours) || 2} ساعة
قائمة الاختبارات القادمة:
${exams
  .slice(0, 8)
  .map(
    (ex: { subject?: string; examDate?: string; notes?: string }, i: number) =>
      `${i + 1}. المادة: ${ex.subject || "عام"} | تاريخ الاختبار: ${ex.examDate || todayIso} | ملاحظات: ${ex.notes || "مراجعة شاملة"}`
  )
  .join("\n")}

الملفات المحفوظة لدى الطالب في مصادرك (اربط المهام بها عند تطابق المادة والموضوع إن وجدت):
${
  validFiles.length > 0
    ? validFiles.map((f) => `- id: "${f.id}" | العنوان: "${f.title}" | المادة: "${f.subject}"`).join("\n")
    : "لا توجد ملفات محفوظة حالياً."
}`,
        system_instruction: `أنت مخطط دراسي ذكي في منصة "درسلي".
أنشئ خطة مذاكرة يومية واقعية ومنظمة باللغة العربية (من 3 إلى 10 أيام كحد أقصى تغطي الأيام حتى الاختبارات):
- title: عنوان الخطة (مثال: خطة الاستعداد لاختبارات الأسبوع).
- examDate: أقرب تاريخ اختبار بصيغة YYYY-MM-DD.
- days: قائمة الأيام، كل يوم له:
  * dayIndex: رقم اليوم (1, 2, 3...)
  * dayLabel: مثال "اليوم الأول · الأحد"
  * dateIso: التاريخ بصيغة YYYY-MM-DD بدءاً من تاريخ اليوم
  * focusSummary: تركيز اليوم في جملة قصيرة
  * tasks: 2 إلى 3 مهام عملية، كل مهمة لها id فريد مثل "d1_t1"، و subject، و topic محدد وواضح، و durationMinutes (مثال 45)، وإذا طابقت المهمة أحد ملفات الطالب المحفوظة ضع linkedFileId و linkedFileTitle من القائمة بالضبط، وإلا اتركهما نصاً فارغاً "".`,
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              examDate: { type: "string" },
              days: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    dayIndex: { type: "integer" },
                    dayLabel: { type: "string" },
                    dateIso: { type: "string" },
                    focusSummary: { type: "string" },
                    tasks: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          id: { type: "string" },
                          subject: { type: "string" },
                          topic: { type: "string" },
                          durationMinutes: { type: "integer" },
                          linkedFileId: { type: "string" },
                          linkedFileTitle: { type: "string" },
                        },
                        required: ["id", "subject", "topic", "durationMinutes"],
                      },
                    },
                  },
                  required: ["dayIndex", "dayLabel", "dateIso", "focusSummary", "tasks"],
                },
              },
            },
            required: ["title", "examDate", "days"],
          },
        },
      });

      const raw = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(raw);
      recordActivity("ask", "خطة المذاكرة", String(parsed.title || "مخطط مذاكرة ذكي"), "success");
      res.json({ plan: parsed });
    } catch (err) {
      recordActivity("ask", "خطة المذاكرة", "فشل إنشاء مخطط المذاكرة", "error");
      handleApiError(res, err);
    }
  });

  // Vite dev middleware or production static serving
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = "true";
    }
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });
    if (process.env.DISABLE_HMR === "true") {
      app.use("/@vite/client", (req, res, next) => {
        delete req.headers["if-none-match"];
        delete req.headers["if-modified-since"];
        const origWrite = res.write.bind(res);
        const origEnd = res.end.bind(res);
        const chunks: Buffer[] = [];
        res.write = ((chunk: unknown) => {
          if (chunk) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
          }
          return true;
        }) as typeof res.write;
        res.end = ((chunk?: unknown) => {
          if (chunk) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
          }
          res.write = origWrite;
          res.end = origEnd;
          if (chunks.length === 0) {
            return origEnd();
          }
          const body = Buffer.concat(chunks)
            .toString("utf8")
            .replace(
              "transport.connect(createHMRHandler(handleMessage));",
              "/* HMR disabled: transport.connect skipped */"
            );
          res.removeHeader("ETag");
          res.setHeader("Content-Length", Buffer.byteLength(body, "utf8"));
          return origEnd(body);
        }) as typeof res.end;
        next();
      });
    }
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Darsli server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
