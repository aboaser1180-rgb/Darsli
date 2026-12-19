import {
  Award,
  Brain,
  Check,
  Crown,
  FileText,
  Loader2,
  Lock,
  LogIn,
  Medal,
  Play,
  RefreshCw,
  Share2,
  Star,
  Trophy,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { JOURNEY_STAGES } from "../data/initialData";
import { StudyPlannerSection } from "./StudyPlannerSection";
import type {
  Achievement,
  LeaderboardEntry,
  PageId,
  SavedFile,
  StudentProfile,
} from "../types";

interface JourneyPageProps {
  student: StudentProfile;
  achievements: Achievement[];
  leaderboardEntries?: LeaderboardEntry[];
  leaderboardLoading?: boolean;
  savedFiles: SavedFile[];
  currentUserId?: string;
  adminToken?: string | null;
  isAuthenticated?: boolean;
  authSubmitting?: boolean;
  onStartChallenge: () => void;
  onClaimWeeklyReward: () => void;
  onOpenSavedFile: (fileId: string) => void;
  onRewardXp: (points: number, countAsSolved?: boolean) => void;
  onNavigate: (page: PageId) => void;
  onGoogleSignIn?: () => void;
  onRefreshLeaderboard?: () => void;
  onShareSite?: () => void;
}

export function JourneyPage({
  student,
  achievements,
  leaderboardEntries,
  leaderboardLoading = false,
  savedFiles,
  currentUserId,
  adminToken = null,
  isAuthenticated = false,
  authSubmitting = false,
  onStartChallenge,
  onClaimWeeklyReward,
  onOpenSavedFile,
  onRewardXp,
  onNavigate,
  onGoogleSignIn,
  onRefreshLeaderboard,
  onShareSite,
}: JourneyPageProps) {
  const [selectedAchievement, setSelectedAchievement] = useState<Achievement | null>(null);

  const { levelNumber, levelTitle, progressPercent } = useMemo(() => {
    const xp = Math.max(0, student.xp);
    let idx = 0;
    for (let i = 0; i < JOURNEY_STAGES.length; i += 1) {
      if (xp >= JOURNEY_STAGES[i].xpRequired) {
        idx = i + 1;
      }
    }
    const currentStageIndex = Math.min(idx, JOURNEY_STAGES.length - 1);
    const prevThreshold = idx === 0 ? 0 : JOURNEY_STAGES[idx - 1].xpRequired;
    const nextThreshold =
      idx < JOURNEY_STAGES.length
        ? JOURNEY_STAGES[idx].xpRequired
        : JOURNEY_STAGES[JOURNEY_STAGES.length - 1].xpRequired + 600;
    const span = Math.max(1, nextThreshold - prevThreshold);
    const pct =
      idx >= JOURNEY_STAGES.length
        ? 100
        : Math.min(100, Math.max(0, Math.round(((xp - prevThreshold) / span) * 100)));

    return {
      levelNumber: idx + 1,
      levelTitle: JOURNEY_STAGES[currentStageIndex]?.title || "البداية",
      progressPercent: pct,
    };
  }, [student.xp]);

  const leaderboard = useMemo(() => {
    if (!isAuthenticated) {
      return [];
    }

    const realEntries = (leaderboardEntries ?? []).map((entry) => {
      const isCurrent = Boolean(currentUserId && entry.id === currentUserId);
      return {
        ...entry,
        name: isCurrent ? `${student.name} (أنت)` : entry.name,
        xp: isCurrent ? student.xp : entry.xp,
        isCurrentUser: isCurrent,
      };
    });

    if (currentUserId && !realEntries.some((e) => e.id === currentUserId)) {
      realEntries.push({
        id: currentUserId,
        name: `${student.name} (أنت)`,
        xp: student.xp,
        isCurrentUser: true,
      });
    }

    return realEntries.sort((a, b) => b.xp - a.xp);
  }, [currentUserId, isAuthenticated, leaderboardEntries, student.name, student.xp]);

  const weeklyProgress = Math.min(student.weeklySolved, student.weeklyTarget);
  const canClaimChallenge =
    weeklyProgress >= student.weeklyTarget && !student.weeklyChallengeClaimed;

  const achievementStyles = [
    {
      icon: Star,
      ring: "bg-gradient-to-br from-amber-300 to-orange-400 text-white shadow-amber-400/30",
      halo: "bg-amber-100/80 dark:bg-amber-950/50",
    },
    {
      icon: Brain,
      ring: "bg-gradient-to-br from-blue-400 to-blue-600 text-white shadow-blue-500/30",
      halo: "bg-blue-100/80 dark:bg-blue-950/50",
    },
    {
      icon: Trophy,
      ring: "bg-gradient-to-br from-emerald-400 to-emerald-600 text-white shadow-emerald-500/30",
      halo: "bg-emerald-100/80 dark:bg-emerald-950/50",
    },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6 sm:space-y-7">
      {/* Top Student Pill + Header matching Screenshot 4 */}
      <div className="space-y-2">
        <div className="flex justify-end sm:justify-start">
          <button
            type="button"
            onClick={() => onNavigate("account")}
            className="inline-flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
          >
            <span>حساب الطالب</span>
            <span className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-extrabold">
              {student.name.trim().charAt(0) || "ز"}
            </span>
          </button>
        </div>

        <div className="space-y-1">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-slate-100">
            رحلتي
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
            تابع تقدمك واجمع النقاط وافتح إنجازات جديدة
          </p>
        </div>
      </div>

      {/* Royal Blue Level Card */}
      <section className="rounded-[28px] bg-gradient-to-br from-[#3B82F6] via-[#2563EB] to-[#1D4ED8] dark:from-[#1D4ED8] dark:to-[#172554] text-white p-5 sm:p-7 shadow-[0_14px_36px_rgba(37,99,235,0.28)] dark:shadow-none dark:border dark:border-blue-800/70 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-full bg-amber-400 text-white flex items-center justify-center shadow-xs">
                <Star className="w-4 h-4 fill-white" />
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold">
                مستوى {levelNumber} · {levelTitle}
              </h2>
            </div>
            <div className="text-base sm:text-lg font-bold text-blue-100 tabular-nums">
              {student.xp} نقطة XP
            </div>
          </div>
        </div>

        {/* 75% Progress Bar to Next Level */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs sm:text-sm font-bold">
            <span className="tabular-nums">{progressPercent}%</span>
            <span className="text-blue-100">المستوى القادم</span>
          </div>
          <div className="h-3.5 w-full rounded-full bg-white/25 overflow-hidden p-0.5">
            <div
              className="h-full rounded-full bg-gradient-to-l from-amber-300 to-yellow-400 transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* White Button inside Blue Card */}
        <button
          type="button"
          onClick={() => onNavigate("sources")}
          className="w-full min-h-[46px] rounded-2xl bg-white hover:bg-blue-50 text-blue-700 font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
        >
          <FileText className="w-4 h-4" />
          <span>عرض الملف</span>
        </button>
      </section>

      {/* Achievements: إنجازاتي (3 Circular Badges) */}
      <section className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
          إنجازاتي
        </h2>

        <div className="grid grid-cols-3 gap-3 sm:gap-5">
          {achievements.map((ach, idx) => {
            const style = achievementStyles[idx % achievementStyles.length];
            const Icon = style.icon;
            return (
              <button
                key={ach.id}
                type="button"
                onClick={() => setSelectedAchievement(ach)}
                className={`flex flex-col items-center text-center gap-2.5 p-3 rounded-2xl hover:bg-white/80 dark:hover:bg-slate-900/80 transition-colors cursor-pointer ${
                  ach.unlocked ? "" : "opacity-65"
                }`}
              >
                <span className={`p-2 rounded-full ${style.halo}`}>
                  <span
                    className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center shadow-md ${
                      ach.unlocked
                        ? style.ring
                        : "bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    <Icon className="w-7 h-7" />
                  </span>
                </span>
                <span className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-200">
                  {ach.title}
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                  {ach.progressText}
                </span>
              </button>
            );
          })}
        </div>

        {selectedAchievement && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-4 flex items-center justify-between gap-4 text-xs sm:text-sm">
            <div>
              <span className="font-extrabold text-blue-600 dark:text-blue-400">
                {selectedAchievement.title}:{" "}
              </span>
              <span className="text-slate-700 dark:text-slate-300">
                {selectedAchievement.description} ({selectedAchievement.progressText})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedAchievement(null)}
              className="text-xs font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
            >
              إغلاق
            </button>
          </div>
        )}
      </section>

      {/* Journey Map: خريطة رحلتي (5 Stages connected path) */}
      <section className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
          خريطة رحلتي
        </h2>

        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-100/90 dark:border-slate-800 p-5 sm:p-6 shadow-[0_6px_22px_rgba(37,99,235,0.05)] dark:shadow-none">
          <div className="grid grid-cols-5 gap-2 items-center relative">
            {/* Connector Line */}
            <div
              aria-hidden="true"
              className="absolute top-6 inset-x-8 h-1 bg-gradient-to-l from-blue-500 via-blue-400 to-slate-200 dark:to-slate-700 rounded-full"
            />

            {JOURNEY_STAGES.map((stage) => {
              const completed = student.xp >= stage.xpRequired;
              return (
                <div
                  key={stage.level}
                  className="relative z-10 flex flex-col items-center text-center gap-2"
                >
                  <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center font-extrabold text-sm tabular-nums shadow-sm transition-transform ${
                      completed
                        ? "bg-gradient-to-br from-[#3B82F6] to-[#1D4ED8] text-white ring-4 ring-white dark:ring-slate-900"
                        : "bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-2 border-blue-300 dark:border-slate-700 ring-4 ring-white dark:ring-slate-900"
                    }`}
                  >
                    {completed ? (
                      <span className="inline-flex items-center gap-0.5">
                        <span>{stage.level}</span>
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    ) : (
                      <Lock className="w-4 h-4" />
                    )}
                  </div>
                  <span className="text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-300">
                    {stage.level === 1 ? "البداية" : `المستوى ${stage.level}`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Feature #6: Smart Study Planner */}
      <StudyPlannerSection
        currentUid={currentUserId}
        adminToken={adminToken}
        savedFiles={savedFiles}
        onOpenSavedFile={onOpenSavedFile}
        onRewardXp={onRewardXp}
      />

      {/* Combined Warm Peach Card: تحدي الأسبوع + المتصدرون matching Screenshot 4 */}
      <section className="rounded-[28px] bg-gradient-to-b from-[#FFE8CE] via-[#FFEEDB] to-[#FFF5EA] dark:from-amber-950/35 dark:via-slate-900 dark:to-slate-900 border border-orange-200/80 dark:border-amber-800/50 p-5 sm:p-6 space-y-4 shadow-sm">
        {/* Top Row: Weekly Challenge + Leaderboard Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-12 h-12 rounded-full bg-orange-500 text-white flex items-center justify-center shadow-sm shrink-0">
              <Trophy className="w-6 h-6" />
            </span>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-orange-700 dark:text-amber-300">
                تحدي الأسبوع
              </h2>
              <p className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">
                حل 10 أسئلة واربح 200 نقطة ({weeklyProgress}/{student.weeklyTarget})
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2.5">
            <span className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
              المتصدرون
            </span>
            {isAuthenticated && onRefreshLeaderboard && (
              <button
                type="button"
                onClick={onRefreshLeaderboard}
                disabled={leaderboardLoading}
                aria-label="تحديث قائمة المتصدرين"
                title="تحديث الترتيب"
                className="w-9 h-9 rounded-full bg-white/90 dark:bg-slate-800 border border-orange-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-orange-50 dark:hover:bg-slate-700 disabled:opacity-60 flex items-center justify-center cursor-pointer transition-colors"
              >
                <RefreshCw
                  className={`w-4 h-4 ${leaderboardLoading ? "animate-spin" : ""}`}
                />
              </button>
            )}
            <button
              type="button"
              onClick={onStartChallenge}
              className="min-h-[40px] px-4 py-2 rounded-full bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
            >
              <span>ابدأ التحدي</span>
              <Play className="w-3.5 h-3.5 fill-white" />
            </button>
          </div>
        </div>

        {canClaimChallenge && (
          <button
            type="button"
            onClick={onClaimWeeklyReward}
            className="w-full min-h-[42px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer"
          >
            أكملت التحدي! استلم 200 نقطة XP الآن
          </button>
        )}

        {/* Real Leaderboard Rows or Clean Sign-In Prompt for Guests */}
        {!isAuthenticated ? (
          <div className="rounded-2xl bg-white/95 dark:bg-slate-900 border border-orange-100 dark:border-slate-800 px-5 py-6 text-center space-y-3">
            <span className="w-12 h-12 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Users className="w-6 h-6" />
            </span>
            <div className="space-y-1">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
                المتصدرون للطلاب المسجلين فقط
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                سجّل دخولك بحسابك لتظهر في الترتيب الحقيقي وتتنافس مع الطلاب المسجلين فعلياً.
              </p>
            </div>
            <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
              {onGoogleSignIn ? (
                <button
                  type="button"
                  disabled={authSubmitting}
                  onClick={onGoogleSignIn}
                  className="min-h-[42px] px-5 py-2 rounded-full bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  {authSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogIn className="w-4 h-4" />
                  )}
                  <span>{authSubmitting ? "جاري تسجيل الدخول..." : "دخول بحساب Google"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate("account")}
                  className="min-h-[42px] px-5 py-2 rounded-full bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>تسجيل الدخول</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {leaderboard.map((entry, idx) => {
              const rankLabels = [
                "المركز الأول",
                "المركز الثاني",
                "المركز الثالث",
                "المركز الرابع",
                "المركز الخامس",
                "المركز السادس",
                "المركز السابع",
                "المركز الثامن",
                "المركز التاسع",
                "المركز العاشر",
              ];
              return (
                <div
                  key={entry.id}
                  className={`rounded-2xl px-4 py-3 flex items-center justify-between gap-4 border transition-colors ${
                    entry.isCurrentUser
                      ? "bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700"
                      : "bg-white/95 dark:bg-slate-900 border-orange-100 dark:border-slate-800"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-full flex items-center justify-center shrink-0">
                      {idx === 0 ? (
                        <Crown className="w-6 h-6 text-amber-500 fill-amber-400" />
                      ) : idx === 1 ? (
                        <Medal className="w-6 h-6 text-slate-400" />
                      ) : idx === 2 ? (
                        <Award className="w-6 h-6 text-amber-700 dark:text-amber-500" />
                      ) : (
                        <span className="text-sm font-extrabold text-blue-600 dark:text-blue-400 tabular-nums">
                          {idx + 1}
                        </span>
                      )}
                    </span>

                    <div className="min-w-0">
                      <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 truncate">
                        {entry.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {rankLabels[idx] || `المركز ${idx + 1}`}
                      </div>
                    </div>
                  </div>

                  <span className="px-3.5 py-1.5 rounded-full bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] text-white text-xs sm:text-sm font-extrabold tabular-nums shrink-0">
                    {entry.xp} نقطة
                  </span>
                </div>
              );
            })}

            {leaderboard.length <= 1 && (
              <div className="rounded-2xl bg-white/80 dark:bg-slate-900/80 border border-dashed border-orange-200 dark:border-slate-700 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs sm:text-sm">
                <span className="text-slate-700 dark:text-slate-300 font-semibold">
                  أنت أول المتصدرين الحقيقيين حالياً. شارك الموقع مع زملائك لبدء المنافسة!
                </span>
                {onShareSite && (
                  <button
                    type="button"
                    onClick={onShareSite}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>مشاركة الموقع</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
