import { signInWithPopup, signOut, type User } from "firebase/auth";
import {
  Activity,
  AlertTriangle,
  Award,
  Ban,
  Check,
  Clock,
  Download,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Megaphone,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
  UserCheck,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, googleProvider } from "../firebase";
import {
  adminSetUserXpInFirestore,
  banUserInFirestore,
  clearLoginLogsInFirestore,
  deleteUserInFirestore,
  fetchAdminFirestoreData,
  saveAppConfigToFirestore,
  unbanUserInFirestore,
} from "../services/firestoreService";
import type {
  AdminActivityLog,
  LoginLogItem,
  ManagedUser,
  PageId,
  PlatformConfig,
  PlatformMetrics,
  SavedFile,
  StudentProfile,
} from "../types";

interface AdminPageProps {
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  firebaseUser: User | null;
  student: StudentProfile;
  onUpdateStudent: (patch: Partial<StudentProfile>) => void;
  savedFiles: SavedFile[];
  onDeleteFile: (id: string) => void;
  onConfigUpdated: (config: PlatformConfig) => void;
  onUsersChanged: () => void;
  onNavigate: (page: PageId) => void;
}

interface AdminDashboardData {
  config: PlatformConfig;
  stats: {
    totalRequests: number;
    askCount: number;
    examCount: number;
    tutorCount: number;
    quizCount: number;
    errorCount: number;
  };
  logs: AdminActivityLog[];
  users: ManagedUser[];
  envConfigured: boolean;
  serverUptimeSeconds: number;
  geminiConfigured: boolean;
}

function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}س ${mins}د`;
  if (mins > 0) return `${mins}د ${secs}ث`;
  return `${secs}ث`;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("ar-SA", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

async function safeParseJson<T>(res: Response): Promise<T> {
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error(
      "خدمة دخول المدير غير متاحة على هذه الاستضافة. يرجى فتح الموقع من الرابط الأساسي الذي يعمل عليه الخادم."
    );
  }
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("استلم التطبيق استجابة غير صالحة من الخادم. يرجى المحاولة مجدداً.");
  }
}

export function AdminPage({
  adminToken,
  onSetAdminToken,
  firebaseUser,
  student,
  onUpdateStudent,
  savedFiles,
  onDeleteFile,
  onConfigUpdated,
  onUsersChanged,
  onNavigate,
}: AdminPageProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envConfigured, setEnvConfigured] = useState(false);

  const [passwordInput, setPasswordInput] = useState("");
  const [confirmPasswordInput, setConfirmPasswordInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [ownerLoginSubmitting, setOwnerLoginSubmitting] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [dashLoading, setDashLoading] = useState(false);
  const [dashError, setDashError] = useState<string | null>(null);

  const [cloudUsers, setCloudUsers] = useState<ManagedUser[]>([]);
  const [cloudMetrics, setCloudMetrics] = useState<PlatformMetrics>({
    totalLogins: 0,
    totalUsers: 0,
  });
  const [loginLogs, setLoginLogs] = useState<LoginLogItem[]>([]);
  const [verifyingAdminSession, setVerifyingAdminSession] = useState(false);

  const [draftConfig, setDraftConfig] = useState<PlatformConfig>({
    announcement: "",
    maintenanceMode: false,
    xpMultiplier: 1,
    enableExamSolver: true,
    enableDiscoverGames: true,
  });
  const [savingConfig, setSavingConfig] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [xpInput, setXpInput] = useState(String(student.xp));
  const [currentPwd, setCurrentPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdError, setPwdError] = useState<string | null>(null);

  const [userSearch, setUserSearch] = useState("");
  const [userFilter, setUserFilter] = useState<"all" | "active" | "banned">("all");
  const [banReasonDraft, setBanReasonDraft] = useState("");
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const isAdminSessionVerified = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL
  );

  useEffect(() => {
    setXpInput(String(student.xp));
  }, [student.xp]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  const fetchStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch("/api/admin/status");
      const data = await safeParseJson<{
        needsSetup?: boolean;
        envConfigured?: boolean;
      }>(res);
      setNeedsSetup(Boolean(data.needsSetup));
      setEnvConfigured(Boolean(data.envConfigured));
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : "تعذر الاتصال بالخادم للتحقق من حالة لوحة المدير."
      );
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const fetchDashboard = useCallback(
    async (token: string) => {
      setDashLoading(true);
      setDashError(null);
      try {
        const res = await fetch("/api/admin/dashboard", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          onSetAdminToken(null);
          setDashboard(null);
          setAuthError("انتهت صلاحية الجلسة. يرجى إدخال كلمة السر مجدداً.");
          return;
        }
        const data = await safeParseJson<AdminDashboardData & { error?: string }>(res);
        if (!res.ok) {
          throw new Error(data.error || "تعذر تحميل بيانات لوحة التحكم.");
        }
        setDashboard(data);
        setDraftConfig(data.config);
        setEnvConfigured(data.envConfigured);
        onConfigUpdated(data.config);

        if (isAdminSessionVerified) {
          const cloudData = await fetchAdminFirestoreData();
          setCloudUsers(cloudData.users);
          setCloudMetrics(cloudData.metrics);
          setLoginLogs(cloudData.loginLogs);
          if (cloudData.config) {
            setDraftConfig(cloudData.config);
            onConfigUpdated(cloudData.config);
          }
        }
      } catch (err) {
        setDashError(err instanceof Error ? err.message : "حدث خطأ أثناء تحميل البيانات.");
      } finally {
        setDashLoading(false);
      }
    },
    [isAdminSessionVerified, onConfigUpdated, onSetAdminToken]
  );

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    if (adminToken) {
      fetchDashboard(adminToken);
    }
  }, [adminToken, fetchDashboard]);

  const handleVerifyAdminSession = async () => {
    setDashError(null);
    setVerifyingAdminSession(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch {
      setDashError("تعذر إتمام توثيق جلسة المدير.");
    } finally {
      setVerifyingAdminSession(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passwordInput.length < 8) {
      setAuthError("يجب أن تتكون كلمة السر من 8 أحرف على الأقل.");
      return;
    }
    if (passwordInput !== confirmPasswordInput) {
      setAuthError("كلمتا السر غير متطابقتين.");
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch("/api/admin/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await safeParseJson<{ token: string; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || "تعذر إعداد كلمة السر.");
      }
      setPasswordInput("");
      setConfirmPasswordInput("");
      setNeedsSetup(false);
      onSetAdminToken(data.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "حدث خطأ غير متوقع.");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!passwordInput) {
      setAuthError("يرجى إدخال كلمة سر المدير.");
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await safeParseJson<{ token: string; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || "كلمة السر غير صحيحة.");
      }
      setPasswordInput("");
      onSetAdminToken(data.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "تعذر تسجيل الدخول.");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleOwnerGoogleLogin = async () => {
    setAuthError(null);
    setOwnerLoginSubmitting(true);
    try {
      let targetUser = firebaseUser;
      if (
        !targetUser ||
        !targetUser.emailVerified ||
        targetUser.email?.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
      ) {
        const result = await signInWithPopup(auth, googleProvider);
        targetUser = result.user;
      }
      const idToken = await targetUser.getIdToken(true);
      const res = await fetch("/api/admin/owner-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      const data = await safeParseJson<{ token: string; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || "هذا الحساب غير مصرح له بالدخول كمالك للموقع.");
      }
      setPasswordInput("");
      setShowForgotHelp(false);
      onSetAdminToken(data.token);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "تعذر التحقق من حساب Google الخاص بالمالك."
      );
    } finally {
      setOwnerLoginSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      try {
        await fetch("/api/admin/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${adminToken}` },
        });
      } catch {
        // Ignore network errors on logout
      }
    }
    onSetAdminToken(null);
    setDashboard(null);
    setPasswordInput("");
    setAuthError(null);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setSavingConfig(true);
    setDashError(null);
    try {
      const res = await fetch("/api/admin/config", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(draftConfig),
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      const data = await safeParseJson<{ config: PlatformConfig; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || "تعذر حفظ الإعدادات.");

      if (isAdminSessionVerified) {
        await saveAppConfigToFirestore(draftConfig);
      }

      onConfigUpdated(data.config);
      showToast("تم حفظ إعدادات المنصة");
      await fetchDashboard(adminToken);
    } catch (err) {
      setDashError(err instanceof Error ? err.message : "تعذر حفظ الإعدادات.");
    } finally {
      setSavingConfig(false);
    }
  };

  const handleClearLogs = async () => {
    if (!adminToken) return;
    try {
      const res = await fetch("/api/admin/logs", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        showToast("تم مسح سجل الطلبات");
        fetchDashboard(adminToken);
      }
    } catch {
      setDashError("تعذر مسح السجلات.");
    }
  };

  const handleClearLoginLogs = async () => {
    if (!adminToken || !isAdminSessionVerified) return;
    try {
      await clearLoginLogsInFirestore();
      setLoginLogs([]);
      showToast("تم مسح سجل الدخولات");
    } catch {
      setDashError("تعذر مسح سجل الدخولات من السحابة.");
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setPwdMsg(null);
    setPwdError(null);

    if (newPwd.length < 8) {
      setPwdError("كلمة السر الجديدة يجب أن لا تقل عن 8 أحرف.");
      return;
    }

    try {
      const res = await fetch("/api/admin/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ currentPassword: currentPwd, newPassword: newPwd }),
      });
      const data = await safeParseJson<{ ok?: boolean; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || "تعذر تحديث كلمة السر.");
      setCurrentPwd("");
      setNewPwd("");
      setPwdMsg("تم تحديث كلمة سر المدير بنجاح.");
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : "تعذر تحديث كلمة السر.");
    }
  };

  const handleExportReport = () => {
    if (!dashboard) return;
    // Report includes usernames and activity counts only — zero emails or passwords
    const report = {
      exportedAt: new Date().toISOString(),
      cloudMetrics,
      registeredUsers: cloudUsers.map((u) => ({
        id: u.id,
        username: u.name,
        grade: u.grade,
        xp: u.xp,
        loginCount: u.loginCount,
        banned: u.banned,
        lastSeenAt: u.lastSeenAt,
      })),
      recentLoginLogs: loginLogs.map((l) => ({
        id: l.id,
        username: l.userName,
        createdAt: l.createdAt,
      })),
      stats: dashboard.stats,
      config: draftConfig,
      recentLogs: dashboard.logs,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `darsli-admin-report-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast("تم تصدير تقرير المنصة");
  };

  const handleUpdateStudentXp = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(xpInput);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const nextXp = Math.round(parsed);

    if (isAdminSessionVerified && firebaseUser) {
      const currentManaged = cloudUsers.find((u) => u.id === firebaseUser.uid);
      if (currentManaged) {
        await adminSetUserXpInFirestore(currentManaged, nextXp);
        if (adminToken) await fetchDashboard(adminToken);
      }
    }
    onUpdateStudent({ xp: nextXp });
    showToast("تم تحديث نقاط الطالب");
  };

  const handleBanUser = async (user: ManagedUser) => {
    if (!adminToken || !isAdminSessionVerified || busyUserId) return;
    setBusyUserId(user.id);
    setDashError(null);
    try {
      await banUserInFirestore(user.id, banReasonDraft.trim());
      showToast(`تم حظر ${user.name}`);
      await fetchDashboard(adminToken);
      onUsersChanged();
    } catch (err) {
      setDashError(err instanceof Error ? err.message : "تعذر حظر المستخدم.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleUnbanUser = async (user: ManagedUser) => {
    if (!adminToken || !isAdminSessionVerified || busyUserId) return;
    setBusyUserId(user.id);
    setDashError(null);
    try {
      await unbanUserInFirestore(user);
      showToast(`تم إلغاء حظر ${user.name}`);
      await fetchDashboard(adminToken);
      onUsersChanged();
    } catch (err) {
      setDashError(err instanceof Error ? err.message : "تعذر إلغاء حظر المستخدم.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeleteUser = async (user: ManagedUser) => {
    if (!adminToken || !isAdminSessionVerified || busyUserId) return;
    setBusyUserId(user.id);
    setDashError(null);
    try {
      await deleteUserInFirestore(user.id);
      showToast(`تم حذف ${user.name} نهائياً`);
      await fetchDashboard(adminToken);
      onUsersChanged();
    } catch (err) {
      setDashError(err instanceof Error ? err.message : "تعذر حذف المستخدم.");
    } finally {
      setBusyUserId(null);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return cloudUsers.filter((u) => {
      const matchesSearch =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.grade.toLowerCase().includes(q);
      const matchesFilter =
        userFilter === "all" ||
        (userFilter === "banned" && u.banned) ||
        (userFilter === "active" && !u.banned);
      return matchesSearch && matchesFilter;
    });
  }, [cloudUsers, userSearch, userFilter]);

  // Locked View (Password Gate)
  if (!adminToken) {
    return (
      <div className="max-w-lg mx-auto pt-4 sm:pt-8 space-y-6">
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 shadow-[0_12px_36px_rgba(37,99,235,0.08)] dark:shadow-none p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-3">
            <span className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#1E40AF] text-white flex items-center justify-center shadow-lg shadow-blue-500/25">
              <Lock className="w-8 h-8" />
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100">
              لوحة تحكم المدير
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {statusLoading
                ? "جاري التحقق من إعدادات الأمان..."
                : needsSetup
                ? "لم يتم ضبط كلمة سر المدير بعد. أنشئ كلمة سر خاصة بك الآن لقفل اللوحة وحمايتها."
                : "منطقة محمية خاصة بصاحب التطبيق. أدخل كلمة السر للدخول."}
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-3.5 text-sm text-red-800 dark:text-red-300 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {!statusLoading && (
            <form
              noValidate
              onSubmit={needsSetup ? handleSetupSubmit : handleLoginSubmit}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-password-input"
                  className="block text-sm font-bold text-slate-700 dark:text-slate-300"
                >
                  {needsSetup ? "كلمة سر المدير الجديدة (8 أحرف فأكثر)" : "كلمة سر المدير"}
                </label>
                <div className="relative">
                  <input
                    id="admin-password-input"
                    type={showPassword ? "text" : "password"}
                    dir="ltr"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoComplete={needsSetup ? "new-password" : "current-password"}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[48px] pl-4 pr-12 py-2.5 text-left rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "إخفاء كلمة السر" : "إظهار كلمة السر"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {needsSetup && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-password-confirm"
                    className="block text-sm font-bold text-slate-700 dark:text-slate-300"
                  >
                    تأكيد كلمة السر
                  </label>
                  <input
                    id="admin-password-confirm"
                    type={showPassword ? "text" : "password"}
                    dir="ltr"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoComplete="new-password"
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    placeholder="أعد كتابة كلمة السر"
                    className="w-full min-h-[48px] px-4 py-2.5 text-left rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting || ownerLoginSubmitting}
                className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] disabled:opacity-60 text-white font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 cursor-pointer transition-all"
              >
                <Unlock className="w-4 h-4" />
                <span>
                  {authSubmitting
                    ? "جاري التحقق..."
                    : needsSetup
                    ? "تثبيت كلمة السر والدخول للوحة"
                    : "دخول المدير"}
                </span>
              </button>

              {!needsSetup && (
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={authSubmitting || ownerLoginSubmitting}
                    onClick={handleOwnerGoogleLogin}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-60 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>
                      {ownerLoginSubmitting
                        ? "جاري التحقق من حساب المالك..."
                        : "دخول مباشر للمالك بحساب Google"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowForgotHelp((v) => !v)}
                    className="w-full text-center text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline py-1 cursor-pointer inline-flex items-center justify-center gap-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{showForgotHelp ? "إخفاء تعليمات كلمة السر" : "نسيت كلمة السر؟ / طريقة تعديلها"}</span>
                  </button>

                  {showForgotHelp && (
                    <div className="rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/70 p-4 text-xs sm:text-sm text-slate-700 dark:text-slate-200 space-y-2 leading-relaxed">
                      <p className="font-extrabold text-slate-900 dark:text-slate-100">
                        أين تُحفظ كلمة سر المدير وكيف تعدّلها؟
                      </p>
                      <p>
                        {envConfigured
                          ? "كلمة السر محفوظة في إعدادات الخادم السرية باسم "
                          : "كلمة السر محفوظة مؤقتاً في ذاكرة الخادم حتى تضبط المتغير السري "}
                        <code dir="ltr" className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 font-code text-xs">
                          ADMIN_PASSCODE
                        </code>
                        {" "}وليست موجودة في كود الواجهة أو قاعدة البيانات.
                      </p>
                      <p>
                        لتغييرها: افتح <strong dir="ltr">Settings &gt; Secrets</strong>، عدّل قيمة{" "}
                        <code dir="ltr" className="font-code text-xs">ADMIN_PASSCODE</code>{" "}
                        إلى أي كلمة سر تريدها (تقبل جميع الحروف والأرقام والرموز)، ثم أعد تشغيل أو نشر التطبيق.
                      </p>
                      <p>
                        ويمكنك حالياً استخدام زر <strong>دخول مباشر للمالك بحساب Google</strong> أعلاه للوصول الفوري إلى اللوحة.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </form>
          )}

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>التحقق يتم على الخادم وقاعدة البيانات</span>
            </span>
            <button
              type="button"
              onClick={() => onNavigate("home")}
              className="font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              العودة للرئيسية
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Authenticated Admin Dashboard View (Usernames Only — Zero Emails Displayed)
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#1E40AF] text-white flex items-center justify-center shadow-md shadow-blue-500/20 shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </span>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100">
              لوحة تحكم المدير
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              يظهر اسم المستخدم فقط لحماية خصوصية الجميع — البريد وكلمة السر مخفيان ومشفران
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {toastMsg && (
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800">
              <Check className="w-3.5 h-3.5" />
              <span>{toastMsg}</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => onNavigate("home")}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>تصفح التطبيق</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("ask")}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>اكتب سؤالاً وحلّه</span>
          </button>
          <button
            type="button"
            onClick={() => fetchDashboard(adminToken)}
            disabled={dashLoading}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${dashLoading ? "animate-spin" : ""}`} />
            <span>تحديث</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 hover:bg-red-100 text-red-700 dark:text-red-300 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>قفل وخروج</span>
          </button>
        </div>
      </div>

      {/* Admin Cloud Session Verification Banner (zero email strings printed) */}
      {!isAdminSessionVerified && (
        <div className="rounded-3xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-extrabold text-amber-900 dark:text-amber-200">
              يلزم توثيق جلسة المدير السحابية
            </h2>
            <p className="text-xs sm:text-sm text-amber-800 dark:text-amber-300 leading-relaxed">
              لعرض أسماء المستخدمين المسجلين وإجمالي الدخولات الحقيقي وتنفيذ الحظر والحذف في قاعدة البيانات، وثّق جلسة المالك الآن.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={verifyingAdminSession}
              onClick={handleVerifyAdminSession}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {verifyingAdminSession ? "جاري التوثيق..." : "توثيق جلسة المدير"}
              </span>
            </button>
            {firebaseUser && (
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="min-h-[42px] px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-bold cursor-pointer"
              >
                تبديل الحساب
              </button>
            )}
          </div>
        </div>
      )}

      {dashError && (
        <div
          role="alert"
          className="rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-4 text-sm text-red-800 dark:text-red-300"
        >
          {dashError}
        </div>
      )}

      {/* 4 Overview Metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900/60 p-4 sm:p-5 space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-blue-700 dark:text-blue-400">
            <span>إجمالي الدخولات الحقيقي</span>
            <LogIn className="w-4 h-4" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {cloudMetrics.totalLogins}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            المستخدمون المسجلون: {cloudMetrics.totalUsers}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-4 sm:p-5 space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>إجمالي طلبات الذكاء</span>
            <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {dashboard?.stats.totalRequests ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            أسئلة {dashboard?.stats.askCount ?? 0} · اختبارات {dashboard?.stats.examCount ?? 0}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-4 sm:p-5 space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>نقاط حسابك النشط</span>
            <Award className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {student.xp}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            مضاعف النقاط: {draftConfig.xpMultiplier}x
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-4 sm:p-5 space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>حالة الخادم</span>
            <ShieldCheck
              className={`w-4 h-4 ${
                dashboard?.geminiConfigured ? "text-emerald-600" : "text-amber-500"
              }`}
            />
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            {draftConfig.maintenanceMode ? "وضع صيانة" : "يعمل بنجاح"}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            التشغيل: {formatUptime(dashboard?.serverUptimeSeconds ?? 0)} · أخطاء:{" "}
            {dashboard?.stats.errorCount ?? 0}
          </div>
        </div>
      </section>

      {/* Users Management Section: Usernames Only + Ban / Unban / Delete */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                المستخدمون المسجلون (اسم المستخدم فقط)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                الإجمالي: {cloudUsers.length} · المحظورون:{" "}
                {cloudUsers.filter((u) => u.banned).length}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(["all", "active", "banned"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setUserFilter(tab)}
                className={`min-h-[36px] px-3.5 py-1 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  userFilter === tab
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                }`}
              >
                {tab === "all" ? "الكل" : tab === "active" ? "نشط" : "محظور"}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="ابحث باسم المستخدم أو المرحلة..."
              className="w-full min-h-[42px] pr-10 pl-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <input
            type="text"
            maxLength={140}
            value={banReasonDraft}
            onChange={(e) => setBanReasonDraft(e.target.value)}
            placeholder="سبب الحظر (اختياري عند الضغط على حظر)"
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {!isAdminSessionVerified ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
            وثّق جلسة المدير أعلاه لعرض وإدارة المستخدمين (يظهر اسم المستخدم فقط).
          </p>
        ) : filteredUsers.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
            لا يوجد مستخدمون مطابقون حالياً.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredUsers.map((user) => {
              const isSelf = Boolean(firebaseUser && user.id === firebaseUser.uid);
              const isBusy = busyUserId === user.id;
              return (
                <div
                  key={user.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
                        {user.name}
                      </span>
                      {user.role === "admin" && (
                        <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                          (مدير)
                        </span>
                      )}
                      {isSelf && (
                        <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400">
                          (أنت)
                        </span>
                      )}
                      <span
                        className={`text-[11px] font-extrabold ${
                          user.banned
                            ? "text-red-600 dark:text-red-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        · {user.banned ? "محظور" : "نشط"}
                      </span>
                    </div>

                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 tabular-nums">
                      <span className="font-bold text-blue-600 dark:text-blue-400">
                        عدد الدخولات: {user.loginCount}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{user.grade}</span>
                      <span aria-hidden="true">·</span>
                      <span>{user.xp} XP</span>
                      <span aria-hidden="true">·</span>
                      <span>آخر دخول: {formatDateTime(user.lastSeenAt)}</span>
                      {user.banned && user.banReason && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-red-600 dark:text-red-400">
                            السبب: {user.banReason}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {user.banned ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleUnbanUser(user)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <UserCheck className="w-4 h-4" />
                        <span>إلغاء الحظر</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleBanUser(user)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Ban className="w-4 h-4" />
                        <span>حظر</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDeleteUser(user)}
                      className="min-h-[40px] px-4 py-2 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 disabled:opacity-50 text-red-700 dark:text-red-300 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Platform Settings & Feature Flags */}
        <form
          onSubmit={handleSaveConfig}
          className="lg:col-span-7 rounded-3xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              إعدادات المنصة والإعلانات
            </h2>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="admin-announcement"
              className="flex items-center gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-300"
            >
              <Megaphone className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>إعلان عام أعلى الصفحة الرئيسية</span>
            </label>
            <input
              id="admin-announcement"
              type="text"
              maxLength={240}
              value={draftConfig.announcement}
              onChange={(e) =>
                setDraftConfig((prev) => ({ ...prev, announcement: e.target.value }))
              }
              placeholder="مثال: اختبار القدرات التجريبي متاح الآن للجميع — بالتوفيق!"
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-sm font-bold text-slate-700 dark:text-slate-300">
              مضاعف نقاط الخبرة (XP)
            </span>
            <div className="grid grid-cols-3 gap-2.5">
              {[1, 1.5, 2].map((mult) => (
                <button
                  key={mult}
                  type="button"
                  onClick={() => setDraftConfig((prev) => ({ ...prev, xpMultiplier: mult }))}
                  className={`min-h-[42px] rounded-xl border text-sm font-extrabold tabular-nums cursor-pointer transition-colors ${
                    draftConfig.xpMultiplier === mult
                      ? "bg-blue-600 border-blue-600 text-white"
                      : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                  }`}
                >
                  {mult}x
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <div className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  تفعيل أداة حل الاختبارات (البوكس الأخضر)
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  السماح للطلاب برفع وحل أسئلة الاختبارات
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draftConfig.enableExamSolver}
                onClick={() =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    enableExamSolver: !prev.enableExamSolver,
                  }))
                }
                className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center cursor-pointer ${
                  draftConfig.enableExamSolver
                    ? "bg-blue-600 justify-start"
                    : "bg-slate-200 dark:bg-slate-700 justify-end"
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  تفعيل المعلم الذكي والتحديات
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  تشغيل بطاقات "اكتشف أكثر" التفاعلية
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draftConfig.enableDiscoverGames}
                onClick={() =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    enableDiscoverGames: !prev.enableDiscoverGames,
                  }))
                }
                className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center cursor-pointer ${
                  draftConfig.enableDiscoverGames
                    ? "bg-blue-600 justify-start"
                    : "bg-slate-200 dark:bg-slate-700 justify-end"
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-amber-700 dark:text-amber-400">
                  وضع الصيانة المؤقت
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  إيقاف طلبات الذكاء الاصطناعي مؤقتاً للطلاب أثناء التحديث
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draftConfig.maintenanceMode}
                onClick={() =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    maintenanceMode: !prev.maintenanceMode,
                  }))
                }
                className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center cursor-pointer ${
                  draftConfig.maintenanceMode
                    ? "bg-amber-500 justify-start"
                    : "bg-slate-200 dark:bg-slate-700 justify-end"
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingConfig}
            className="w-full min-h-[46px] px-5 py-2.5 rounded-2xl bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] text-white font-extrabold text-sm cursor-pointer transition-all"
          >
            {savingConfig ? "جاري الحفظ..." : "حفظ وتطبيق الإعدادات"}
          </button>
        </form>

        {/* Student Quick Control & Security Password Card */}
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <Users className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                حسابك النشط والملفات
              </h2>
            </div>

            <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-1">
              <div>
                اسم المستخدم:{" "}
                <strong className="text-slate-900 dark:text-slate-100">{student.name}</strong> (
                {student.grade})
              </div>
              <div>
                عدد مرات دخولك:{" "}
                <span className="tabular-nums font-bold">{student.loginCount ?? 1}</span>
              </div>
            </div>

            <form onSubmit={handleUpdateStudentXp} className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                value={xpInput}
                onChange={(e) => setXpInput(e.target.value)}
                aria-label="تعديل نقاط XP"
                className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
              />
              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap"
              >
                تعديل XP
              </button>
            </form>

            {savedFiles.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 max-h-44 overflow-y-auto">
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  ملفاتك المحفوظة ({savedFiles.length})
                </div>
                {savedFiles.map((file) => (
                  <div
                    key={file.id}
                    className="flex items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-800/70 px-3 py-2 rounded-xl"
                  >
                    <span
                      dir="auto"
                      className="font-semibold text-slate-800 dark:text-slate-200 truncate"
                    >
                      {file.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteFile(file.id)}
                      aria-label={`حذف ${file.title}`}
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Security Card */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                أمان الدخول
              </h2>
            </div>

            {envConfigured ? (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed bg-blue-50/70 dark:bg-blue-950/40 p-3.5 rounded-2xl border border-blue-100 dark:border-blue-900/60">
                كلمة سر المدير محمية حالياً عبر متغير البيئة السري{" "}
                <code dir="ltr">ADMIN_PASSCODE</code> في إعدادات المشروع.
              </p>
            ) : (
              <form noValidate onSubmit={handleChangePassword} className="space-y-3">
                <input
                  type="password"
                  dir="ltr"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="current-password"
                  value={currentPwd}
                  onChange={(e) => setCurrentPwd(e.target.value)}
                  placeholder="كلمة السر الحالية"
                  className="w-full min-h-[42px] px-3.5 py-2 text-left rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
                />
                <input
                  type="password"
                  dir="ltr"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="new-password"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  placeholder="كلمة السر الجديدة (8 أحرف فأكثر)"
                  className="w-full min-h-[42px] px-3.5 py-2 text-left rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
                />
                {pwdError && <p className="text-xs text-red-600 dark:text-red-400">{pwdError}</p>}
                {pwdMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{pwdMsg}</p>}
                <button
                  type="submit"
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold cursor-pointer"
                >
                  تحديث كلمة السر
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Real Sign-In History Log from Firestore (Username Only — No Email) */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              سجل عمليات الدخول الحقيقية (اسم المستخدم فقط)
            </h2>
          </div>

          {isAdminSessionVerified && loginLogs.length > 0 && (
            <button
              type="button"
              onClick={handleClearLoginLogs}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-red-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>مسح سجل الدخولات</span>
            </button>
          )}
        </div>

        {!isAdminSessionVerified ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
            وثّق جلسة المدير أعلاه لعرض سجل عمليات الدخول.
          </p>
        ) : loginLogs.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
            لا توجد عمليات دخول مسجلة حتى الآن.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-2 font-bold">اسم المستخدم</th>
                  <th className="py-2.5 px-2 font-bold">وقت الدخول</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loginLogs.map((log) => (
                  <tr key={log.id} className="text-slate-700 dark:text-slate-300">
                    <td className="py-2.5 px-2 font-bold">{log.userName}</td>
                    <td className="py-2.5 px-2 tabular-nums text-slate-500 dark:text-slate-400">
                      {formatDateTime(log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Server AI Activity Log */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              سجل طلبات الذكاء الاصطناعي
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportReport}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تصدير التقرير</span>
            </button>
            <button
              type="button"
              onClick={handleClearLogs}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-red-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>مسح السجل</span>
            </button>
          </div>
        </div>

        {!dashboard?.logs || dashboard.logs.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
            لا توجد عمليات مسجلة بعد في هذه الجلسة.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-2 font-bold">الخدمة</th>
                  <th className="py-2.5 px-2 font-bold">المادة / القسم</th>
                  <th className="py-2.5 px-2 font-bold">التفاصيل</th>
                  <th className="py-2.5 px-2 font-bold">الحالة</th>
                  <th className="py-2.5 px-2 font-bold">الوقت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {dashboard.logs.map((log) => (
                  <tr key={log.id} className="text-slate-700 dark:text-slate-300">
                    <td className="py-2.5 px-2 font-bold">{log.endpoint}</td>
                    <td className="py-2.5 px-2">{log.subject}</td>
                    <td className="py-2.5 px-2 max-w-[260px] truncate">{log.summary}</td>
                    <td className="py-2.5 px-2">
                      <span
                        className={`font-bold ${
                          log.status === "success"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {log.status === "success" ? "ناجح" : "خطأ"}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 tabular-nums text-slate-500 dark:text-slate-400">
                      {new Date(log.timestamp).toLocaleTimeString("ar-SA", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
