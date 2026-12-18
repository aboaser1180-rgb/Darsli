import {
  ChevronLeft,
  FileText,
  Lightbulb,
  Megaphone,
  MessageSquareText,
  Mic,
  MoreHorizontal,
  Play,
  Share2,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { useState } from "react";
import booksLightbulbImg from "../assets/images/home_books_lightbulb_1797627385834.jpg";
import goldenTrophyImg from "../assets/images/home_golden_trophy_1797627385498.jpg";
import robotTutorImg from "../assets/images/home_robot_tutor_1797627384084.jpg";
import type { PageId, StudentProfile } from "../types";
import { GoldenTrophyIllustration, RobotBookIllustration } from "./StudyIllustrations";

interface HomePageProps {
  student: StudentProfile;
  savedCount: number;
  announcement?: string;
  maintenanceMode?: boolean;
  isAdmin?: boolean;
  onNavigate: (page: PageId) => void;
  onStartQuestion: (questionText: string) => void;
  onShareSite?: () => void;
}

export function HomePage({
  student,
  savedCount,
  announcement = "",
  maintenanceMode = false,
  isAdmin = false,
  onNavigate,
  onStartQuestion,
  onShareSite,
}: HomePageProps) {
  const [listening, setListening] = useState(false);
  const [showMoreActions, setShowMoreActions] = useState(false);
  const [robotImgError, setRobotImgError] = useState(false);
  const [booksImgError, setBooksImgError] = useState(false);
  const [trophyImgError, setTrophyImgError] = useState(false);

  const handleQuickVoice = () => {
    const SpeechRecognitionCtor =
      (
        window as unknown as {
          SpeechRecognition?: new () => unknown;
          webkitSpeechRecognition?: new () => unknown;
        }
      ).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      onNavigate("ask");
      return;
    }

    try {
      const rec = new SpeechRecognitionCtor() as {
        lang: string;
        interimResults: boolean;
        onresult: (event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
      };
      rec.lang = "ar-SA";
      rec.interimResults = false;
      setListening(true);
      rec.onresult = (event) => {
        const text = event.results[0]?.[0]?.transcript?.trim() || "";
        setListening(false);
        if (text) {
          onStartQuestion(text);
        }
      };
      rec.onend = () => setListening(false);
      rec.onerror = () => setListening(false);
      rec.start();
    } catch {
      setListening(false);
      onNavigate("ask");
    }
  };

  const steps = [
    {
      id: "step-ask",
      title: "اسأل سؤالك",
      description: "اكتب أو تحدث سؤالك الدراسي.",
      icon: MessageSquareText,
      iconBg:
        "bg-[#DCEBFF] dark:bg-blue-950/70 text-[#1D4ED8] dark:text-blue-400",
      action: () => onNavigate("ask"),
    },
    {
      id: "step-understand",
      title: "افهم خطوة بخطوة",
      description: "ترتيب الحل وشرحه بأسلوب مبسط.",
      icon: Lightbulb,
      iconBg:
        "bg-[#F1E4FF] dark:bg-purple-950/60 text-[#8B3DFF] dark:text-purple-400",
      action: () => onNavigate("ask"),
    },
    {
      id: "step-learn",
      title: "تعلم بذكاء",
      description: "راجع الخطوات وثبت المعلومة.",
      icon: TrendingUp,
      iconBg:
        "bg-[#D9F8EA] dark:bg-emerald-950/60 text-[#059669] dark:text-emerald-400",
      action: () => onNavigate("journey"),
    },
  ];

  const moreShortcuts = [
    {
      id: "more-sources",
      label: "مصادرك المحفوظة",
      meta: `${savedCount} ملف`,
      icon: FileText,
      action: () => onNavigate("sources"),
    },
    {
      id: "more-journey",
      label: "رحلتي وتقاريري",
      meta: `${student.xp} XP`,
      icon: TrendingUp,
      action: () => onNavigate("journey"),
    },
    {
      id: "more-ask",
      label: "تلخيص درس أو واجب",
      meta: "فتح المساعد",
      icon: Sparkles,
      action: () => onNavigate("ask"),
    },
    ...(onShareSite
      ? [
          {
            id: "more-share",
            label: "مشاركة الموقع",
            meta: "إرسال الرابط",
            icon: Share2,
            action: () => onShareSite(),
          },
        ]
      : []),
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-5 sm:space-y-6 pb-4">
      {(announcement || maintenanceMode) && (
        <div
          className={`rounded-2xl px-4 py-3 border text-xs sm:text-sm font-bold flex items-center gap-2.5 ${
            maintenanceMode
              ? "bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300"
              : "bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200"
          }`}
        >
          <Megaphone className="w-4 h-4 shrink-0" />
          <span>
            {maintenanceMode
              ? isAdmin
                ? "وضع الصيانة المؤقت مفعّل للطلاب — يمكنك أنت كمدير التصفح وحل الأسئلة بشكل طبيعي."
                : "تنبيه الإدارة: المساعد الذكي في وضع صيانة مؤقت حالياً."
              : announcement}
          </span>
        </div>
      )}

      {/* Atmospheric Hero Greeting + 3D Cute Robot Mascot */}
      <section className="relative overflow-hidden rounded-[32px] bg-[radial-gradient(ellipse_at_28%_45%,#DBEAFE_0%,#EAF2FF_52%,#F4F7FF_100%)] dark:bg-[radial-gradient(ellipse_at_28%_45%,#1E3A8A55_0%,#0F172A_72%)] px-4 sm:px-8 py-4 sm:py-5 flex items-center justify-between gap-3 sm:gap-6">
        <div className="relative z-10 space-y-1.5 sm:space-y-2 flex-1 min-w-0">
          <h1 className="text-[2rem] sm:text-5xl font-extrabold text-[#0B2265] dark:text-white tracking-tight leading-tight flex items-center gap-2">
            <span>أهلاً بك</span>
            <span aria-hidden="true" className="inline-block origin-bottom-right">
              👋
            </span>
          </h1>
          <p className="text-sm sm:text-lg font-bold text-[#1E3A8A] dark:text-blue-200 leading-snug">
            معاً نحو مستقبل أفضل
          </p>
        </div>

        <div className="relative w-36 h-36 sm:w-52 sm:h-52 shrink-0 flex items-center justify-center">
          {robotImgError ? (
            <RobotBookIllustration />
          ) : (
            <img
              src={robotTutorImg}
              alt="مساعدك التعليمي الذكي"
              referrerPolicy="no-referrer"
              onError={() => setRobotImgError(true)}
              style={{
                maskImage:
                  "radial-gradient(ellipse 76% 78% at 50% 50%, black 66%, transparent 100%)",
                WebkitMaskImage:
                  "radial-gradient(ellipse 76% 78% at 50% 50%, black 66%, transparent 100%)",
              }}
              className="w-full h-full object-contain select-none pointer-events-none"
            />
          )}
        </div>
      </section>

      {/* Three Connected Quick Action Tiles */}
      <section aria-label="إجراءات سريعة" className="space-y-3">
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <button
            type="button"
            onClick={() => onNavigate("ask")}
            className="min-h-[104px] sm:min-h-[118px] rounded-[26px] bg-white dark:bg-slate-900 border border-white/80 dark:border-slate-800 shadow-[0_10px_28px_rgba(37,99,235,0.09)] dark:shadow-none hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(37,99,235,0.14)] px-2.5 sm:px-4 py-3.5 flex flex-col items-center justify-center gap-2.5 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] text-white flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.32)]">
              <Play className="w-6 h-6 fill-white translate-x-0.5" />
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-[#0B2265] dark:text-slate-100 whitespace-nowrap">
              ابدأ من هنا
            </span>
          </button>

          <button
            type="button"
            onClick={handleQuickVoice}
            className={`min-h-[104px] sm:min-h-[118px] rounded-[26px] bg-white dark:bg-slate-900 border shadow-[0_10px_28px_rgba(37,99,235,0.09)] dark:shadow-none hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(37,99,235,0.14)] px-2.5 sm:px-4 py-3.5 flex flex-col items-center justify-center gap-2.5 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              listening
                ? "border-red-300 dark:border-red-700 ring-2 ring-red-400/40"
                : "border-white/80 dark:border-slate-800"
            }`}
          >
            <span
              className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full text-white flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.32)] transition-colors ${
                listening
                  ? "bg-gradient-to-b from-red-500 to-red-600"
                  : "bg-gradient-to-b from-[#2563EB] to-[#1D4ED8]"
              }`}
            >
              <Mic className="w-6 h-6" />
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-[#0B2265] dark:text-slate-100 whitespace-nowrap">
              {listening ? "تحدث الآن..." : "الأوامر الصوتية"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowMoreActions((prev) => !prev)}
            aria-expanded={showMoreActions}
            className={`min-h-[104px] sm:min-h-[118px] rounded-[26px] bg-white dark:bg-slate-900 border shadow-[0_10px_28px_rgba(37,99,235,0.09)] dark:shadow-none hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(124,58,237,0.14)] px-2.5 sm:px-4 py-3.5 flex flex-col items-center justify-center gap-2.5 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 ${
              showMoreActions
                ? "border-purple-300 dark:border-purple-700"
                : "border-white/80 dark:border-slate-800"
            }`}
          >
            <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-b from-[#9B72FF] to-[#7C4DFF] text-white flex items-center justify-center shadow-[0_6px_16px_rgba(124,77,255,0.32)]">
              <MoreHorizontal className="w-6 h-6" />
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-[#0B2265] dark:text-slate-100 whitespace-nowrap">
              المزيد
            </span>
          </button>
        </div>

        {showMoreActions && (
          <div className="rounded-[24px] bg-white/95 dark:bg-slate-900 border border-blue-100 dark:border-slate-800 shadow-[0_8px_24px_rgba(37,99,235,0.07)] dark:shadow-none p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {moreShortcuts.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setShowMoreActions(false);
                    item.action();
                  }}
                  className="min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-[#F4F7FF] dark:bg-slate-800/80 hover:bg-blue-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2.5 text-right transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="text-xs sm:text-sm font-bold text-[#0B2265] dark:text-slate-100 truncate">
                      {item.label}
                    </span>
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                    {item.meta}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Royal Blue Feature Banner ("معك في كل خطوة") */}
      <button
        type="button"
        onClick={() => onNavigate("ask")}
        className="w-full text-right relative overflow-hidden rounded-[28px] bg-gradient-to-l from-[#1246C8] via-[#1A56DB] to-[#1D5AE3] dark:from-[#0F318C] dark:via-[#1742B8] dark:to-[#1E3A8A] text-white min-h-[146px] sm:min-h-[172px] pr-5 sm:pr-8 pl-2 sm:pl-4 py-4 shadow-[0_14px_34px_rgba(26,86,219,0.28)] dark:shadow-none hover:brightness-[1.03] flex items-center justify-between gap-3 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
      >
        <div
          aria-hidden="true"
          className="absolute -right-12 -bottom-16 w-56 h-56 rounded-full bg-white/10 pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute right-1/3 -top-20 w-64 h-44 rounded-full bg-sky-300/15 pointer-events-none"
        />

        <div className="relative z-10 space-y-2 flex-1 min-w-0">
          <div className="text-xs sm:text-sm font-bold text-blue-100/95">
            مساعدك التعليمي الذكي
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold leading-tight tracking-tight">
            معك في كل خطوة
          </h2>
          <p className="text-xs sm:text-sm font-semibold text-blue-100/95 flex flex-wrap items-center gap-1.5">
            <span>تعلم</span>
            <span aria-hidden="true">·</span>
            <span>استكشف</span>
            <span aria-hidden="true">·</span>
            <span>حقق أهدافك</span>
          </p>
        </div>

        <div className="relative z-10 w-32 h-32 sm:w-40 sm:h-40 shrink-0 flex items-center justify-center">
          {booksImgError ? (
            <Lightbulb className="w-16 h-16 text-amber-300" />
          ) : (
            <img
              src={booksLightbulbImg}
              alt="كتب دراسية ومصباح أفكار"
              referrerPolicy="no-referrer"
              onError={() => setBooksImgError(true)}
              style={{
                maskImage:
                  "radial-gradient(ellipse 78% 80% at 50% 50%, black 62%, transparent 100%)",
                WebkitMaskImage:
                  "radial-gradient(ellipse 78% 80% at 50% 50%, black 62%, transparent 100%)",
              }}
              className="w-full h-full object-contain select-none pointer-events-none"
            />
          )}
        </div>
      </button>

      {/* Section: كيف يعمل درسلي؟ */}
      <section className="space-y-4 pt-1">
        <div className="text-center space-y-1">
          <div className="flex items-center justify-center gap-3 text-xs sm:text-sm font-bold text-[#1D4ED8] dark:text-blue-400">
            <span className="h-px w-14 sm:w-24 bg-gradient-to-l from-blue-500/80 to-transparent" />
            <span>من السؤال إلى الفهم</span>
            <span className="h-px w-14 sm:w-24 bg-gradient-to-r from-blue-500/80 to-transparent" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B2265] dark:text-slate-100">
            كيف يعمل درسلي؟
          </h2>
        </div>

        <div className="space-y-3">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <button
                key={step.id}
                type="button"
                onClick={step.action}
                className="w-full text-right rounded-full bg-white dark:bg-slate-900 border border-white/80 dark:border-slate-800 shadow-[0_8px_24px_rgba(37,99,235,0.07)] dark:shadow-none hover:shadow-[0_12px_30px_rgba(37,99,235,0.12)] px-3.5 sm:px-5 py-3 flex items-center justify-between gap-3.5 transition-all duration-200 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span
                    className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center shrink-0 ${step.iconBg}`}
                  >
                    <Icon className="w-6 h-6" />
                  </span>

                  <div className="min-w-0 space-y-0.5">
                    <h3 className="text-base sm:text-lg font-extrabold text-[#0B2265] dark:text-slate-100 leading-tight truncate">
                      {step.title}
                    </h3>
                    <p className="text-xs sm:text-sm font-medium text-[#475569] dark:text-slate-400 truncate sm:whitespace-normal">
                      {step.description}
                    </p>
                  </div>
                </div>

                <ChevronLeft className="w-5 h-5 text-[#2563EB] dark:text-blue-400 group-hover:-translate-x-0.5 shrink-0 transition-transform" />
              </button>
            );
          })}
        </div>
      </section>

      {/* Bottom Motivational Banner with 3D Golden Trophy */}
      <button
        type="button"
        onClick={() => onNavigate("journey")}
        className="w-full text-right relative overflow-hidden rounded-[28px] bg-gradient-to-l from-[#BDD7FF] via-[#CFE3FF] to-[#C8DEFF] dark:from-blue-950/80 dark:via-slate-900 dark:to-blue-950/60 border border-white/60 dark:border-blue-800/60 px-5 sm:px-8 py-2.5 sm:py-3.5 min-h-[88px] sm:min-h-[104px] flex items-center justify-between gap-3 shadow-[0_8px_24px_rgba(37,99,235,0.08)] dark:shadow-none hover:brightness-[0.98] transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <div className="space-y-1.5 flex-1 min-w-0">
          <h2 className="text-lg sm:text-2xl font-extrabold text-[#0B2265] dark:text-slate-100 leading-tight">
            مع درسلي ... النجاح أسهل
          </h2>
          <div className="h-1 w-32 sm:w-44 rounded-full bg-gradient-to-l from-amber-400 via-amber-300 to-transparent" />
        </div>

        <div className="relative w-20 h-20 sm:w-28 sm:h-28 shrink-0 flex items-center justify-center">
          {trophyImgError ? (
            <GoldenTrophyIllustration />
          ) : (
            <img
              src={goldenTrophyImg}
              alt="كأس النجاح"
              referrerPolicy="no-referrer"
              onError={() => setTrophyImgError(true)}
              style={{
                maskImage:
                  "radial-gradient(ellipse 76% 78% at 50% 50%, black 66%, transparent 100%)",
                WebkitMaskImage:
                  "radial-gradient(ellipse 76% 78% at 50% 50%, black 66%, transparent 100%)",
              }}
              className="w-full h-full object-contain select-none pointer-events-none"
            />
          )}
        </div>
      </button>
    </div>
  );
}
