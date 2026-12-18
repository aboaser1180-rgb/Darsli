import {
  Award,
  BookOpen,
  Check,
  FolderOpen,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  Share2,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
} from "lucide-react";
import { useEffect, useState } from "react";
import { SUBJECTS } from "../data/initialData";
import type { PageId, StudentProfile } from "../types";

interface AccountPageProps {
  student: StudentProfile;
  savedFilesCount: number;
  isDark: boolean;
  isAuthenticated?: boolean;
  authSubmitting?: boolean;
  authError?: string | null;
  syncLoading?: boolean;
  onToggleDark: () => void;
  onUpdateStudent: (patch: Partial<StudentProfile>) => void;
  onNavigate: (page: PageId) => void;
  onRefreshCloud: () => void;
  onGoogleSignIn?: () => void;
  onSignOut: () => void;
  onShareSite?: () => void;
}

export function AccountPage({
  student,
  savedFilesCount,
  isDark,
  isAuthenticated = false,
  authSubmitting = false,
  authError = null,
  syncLoading = false,
  onToggleDark,
  onUpdateStudent,
  onNavigate,
  onRefreshCloud,
  onGoogleSignIn,
  onSignOut,
  onShareSite,
}: AccountPageProps) {
  const [name, setName] = useState(student.name);
  const [grade, setGrade] = useState(student.grade);
  const [favoriteSubject, setFavoriteSubject] = useState(student.favoriteSubject);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    setName(student.name);
    setGrade(student.grade);
    setFavoriteSubject(student.favoriteSubject);
  }, [student.favoriteSubject, student.grade, student.name]);

  const grades = [
    "الأول المتوسط",
    "الثاني المتوسط",
    "الثالث المتوسط",
    "الأول الثانوي",
    "الثاني الثانوي",
    "الثالث الثانوي",
    "المرحلة الجامعية",
  ];

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateStudent({
      name: name.trim() || (isAuthenticated ? "طالب درسلي" : "زائر"),
      grade,
      favoriteSubject,
    });
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2500);
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100">
            حسابي
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
            {isAuthenticated
              ? "الدخول يتم عبر Google مع إخفاء بريدك الإلكتروني عن المدير والمشرفين وباقي المستخدمين"
              : "أنت تتصفح الآن بحرية بدون تسجيل دخول، ويمكنك ربط حساب Google اختيارياً لحفظ بياناتك سحابياً"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate("ask")}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>اكتب سؤالاً جديداً</span>
          </button>

          {isAuthenticated ? (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 hover:bg-red-100 text-red-700 dark:text-red-300 font-bold text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
          ) : (
            onGoogleSignIn && (
              <button
                type="button"
                disabled={authSubmitting}
                onClick={onGoogleSignIn}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {authSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                <span>{authSubmitting ? "جاري الدخول..." : "دخول بحساب Google"}</span>
              </button>
            )
          )}
        </div>
      </div>

      {!isAuthenticated && onGoogleSignIn && (
        <div className="rounded-2xl bg-gradient-to-l from-blue-50 to-indigo-50 dark:from-blue-950/40 dark:to-slate-900 border border-blue-200 dark:border-blue-800/80 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>حفظ ملفاتك ونقاطك سحابياً (اختياري)</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              ملفاتك تحفظ تلقائياً على جهازك حالياً. سجّل بحساب Google لمزامنتها عبر جميع أجهزتك مع إخفاء بريدك تماماً عن الإدارة.
            </p>
            {authError && (
              <p role="alert" className="text-xs font-bold text-red-700 dark:text-red-400 pt-1">
                {authError}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={authSubmitting}
            onClick={onGoogleSignIn}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 shadow-sm"
          >
            {authSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
            <span>{authSubmitting ? "جاري التسجيل..." : "ربط بحساب Google"}</span>
          </button>
        </div>
      )}

      {/* Eye Comfort Night Study Mode Banner */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-slate-800 text-blue-600 dark:text-amber-300 flex items-center justify-center shrink-0">
            {isDark ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
          </span>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              وضع الدراسة الليلية (الوضع الداكن)
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              ألوان هادئة ومريحة للعين أثناء المذاكرة في الإضاءة المنخفضة
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleDark}
          className={`min-h-[42px] px-5 py-2 rounded-xl text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            isDark
              ? "bg-amber-400/15 text-amber-300 border border-amber-400/30 hover:bg-amber-400/25"
              : "bg-slate-900 text-white hover:bg-slate-800"
          }`}
        >
          {isDark ? "تفعيل الوضع النهاري" : "تفعيل الوضع الداكن"}
        </button>
      </div>

      {/* Share Website Card */}
      {onShareSite && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Share2 className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                مشاركة الموقع مع زملائك
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                انسخ رابط درسلي أو أرسله مباشرة عبر واتساب وتيليجرام
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onShareSite}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Share2 className="w-4 h-4" />
            <span>مشاركة الآن</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Profile Summary Card (Zero Google email or photo shown) */}
        <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <User className="w-8 h-8" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
                {student.name}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {student.grade} · {student.favoriteSubject}
              </p>
              <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-semibold">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isAuthenticated
                    ? "بريدك الإلكتروني مخفي عن المدير والمشرفين"
                    : "ملفاتك محفوظة في جهازك فقط بشكل خاص"}
                </span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 text-center">
              <div className="text-lg font-extrabold text-blue-600 dark:text-blue-400 tabular-nums">
                {student.xp}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">نقطة XP</div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 text-center">
              <div className="text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                {savedFilesCount}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">ملف محفوظ</div>
            </div>
            <div className="p-3 rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 text-center border border-blue-100 dark:border-blue-900/60">
              <div className="text-lg font-extrabold text-blue-700 dark:text-blue-300 tabular-nums flex items-center justify-center gap-1">
                <LogIn className="w-4 h-4" />
                <span>{isAuthenticated ? student.loginCount ?? 1 : "حر"}</span>
              </div>
              <div className="text-xs text-blue-700/80 dark:text-blue-300/80 mt-0.5">
                {isAuthenticated ? "عدد مرات دخولك الحقيقي" : "دخول مباشر بدون تسجيل"}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 text-center">
              <div className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {student.streakDays} أيام
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">استمرار</div>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate("sources")}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium flex items-center justify-between transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-blue-500 dark:text-blue-400" />
                <span>الانتقال إلى الملفات المحفوظة</span>
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {savedFilesCount} ملف
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("journey")}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium flex items-center justify-between transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>متابعة رحلتي والمتصدرين</span>
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {student.xp} XP
              </span>
            </button>
          </div>
        </div>

        {/* Edit Account Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5"
        >
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-blue-500 dark:text-blue-400" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              تحديث اسم الظهور والبيانات الدراسية
            </h2>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="student-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                الاسم الظاهر في التطبيق
              </label>
              <input
                id="student-name"
                type="text"
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="student-grade"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  المرحلة الدراسية
                </label>
                <select
                  id="student-grade"
                  value={grade}
                  onChange={(e) => setGrade(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {grades.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="student-subject"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  المادة المفضلة
                </label>
                <select
                  id="student-subject"
                  value={favoriteSubject}
                  onChange={(e) => setFavoriteSubject(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={onRefreshCloud}
                disabled={syncLoading}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${syncLoading ? "animate-spin" : ""}`} />
                <span>مزامنة البيانات من السحابة</span>
              </button>
            ) : (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                يتم حفظ التغييرات تلقائياً على جهازك
              </span>
            )}

            <div className="flex items-center gap-3">
              {savedBanner && (
                <span className="text-xs sm:text-sm font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                  <Check className="w-4 h-4" />
                  <span>تم حفظ البيانات</span>
                </span>
              )}
              <button
                type="submit"
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white font-semibold text-sm transition-colors cursor-pointer"
              >
                حفظ التغييرات
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Admin Dashboard Entry Card */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-blue-950/80 text-white dark:text-blue-300 flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5" />
          </span>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              لوحة تحكم المدير
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              متابعة الدخولات الحقيقية وإدارة المستخدمين — محمية بكلمة سر خاصة
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate("admin")}
          className="min-h-[42px] px-5 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          <Lock className="w-4 h-4" />
          <span>دخول لوحة المدير</span>
        </button>
      </div>
    </div>
  );
}
