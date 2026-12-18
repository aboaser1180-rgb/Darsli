import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Layers,
  Loader2,
  Network,
  RotateCcw,
  Share2,
  Sparkles,
  Timer,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  createFriendChallengeInFirestore,
  fetchChallengeAttemptsFromFirestore,
  fetchFriendChallengeFromFirestore,
  submitChallengeAttemptInFirestore,
} from "../services/firestoreService";
import type {
  ChallengeAttempt,
  FlashcardItem,
  FriendChallenge,
  MindMapResult,
  QuizQuestion,
} from "../types";
import { getClientId } from "../utils/clientIdentity";
import {
  downloadDataUrlAsPng,
  renderMindMapToPngDataUrl,
} from "../utils/studyExporter";

export interface StudySourceInput {
  title: string;
  subject: string;
  content: string;
}

/* ============================================================================
 * 1. Smart Flashcards Modal (بطاقات المراجعة السريعة)
 * ============================================================================ */
export function FlashcardsModal({
  isOpen,
  onClose,
  source,
  adminToken,
  onRewardXp,
}: {
  isOpen: boolean;
  onClose: () => void;
  source: StudySourceInput | null;
  adminToken?: string | null;
  onRewardXp: (points: number, countAsSolved?: boolean) => void;
}) {
  const [cards, setCards] = useState<FlashcardItem[]>([]);
  const [queue, setQueue] = useState<number[]>([]);
  const [knownIds, setKnownIds] = useState<Record<string, boolean>>({});
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [xpAwarded, setXpAwarded] = useState(false);

  const loadCards = async () => {
    if (!source) return;
    setLoading(true);
    setError(null);
    setFlipped(false);
    setShowHint(false);
    setKnownIds({});
    setXpAwarded(false);

    try {
      const res = await fetch("/api/flashcards", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Client-Id": getClientId(),
          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        },
        body: JSON.stringify(source),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر إنشاء بطاقات المراجعة");
      const list: FlashcardItem[] = Array.isArray(data.flashcards) ? data.flashcards : [];
      setCards(list);
      setQueue(list.map((_, i) => i));
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && source) {
      void loadCards();
    }
  }, [isOpen, source?.title, source?.subject]);

  if (!isOpen || !source) return null;

  const activeIdx = queue[0];
  const activeCard = activeIdx !== undefined ? cards[activeIdx] : undefined;
  const knownCount = Object.values(knownIds).filter(Boolean).length;
  const completedAll = cards.length > 0 && queue.length === 0;

  const handleMarkKnown = () => {
    if (!activeCard) return;
    const nextKnown = { ...knownIds, [activeCard.id]: true };
    setKnownIds(nextKnown);
    const nextQueue = queue.slice(1);
    setQueue(nextQueue);
    setFlipped(false);
    setShowHint(false);

    if (nextQueue.length === 0 && !xpAwarded) {
      setXpAwarded(true);
      onRewardXp(20, false);
    }
  };

  const handleNeedsReview = () => {
    if (!activeCard) return;
    const [, ...rest] = queue;
    setQueue([...rest, activeIdx]);
    setFlipped(false);
    setShowHint(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="بطاقات المراجعة السريعة"
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate">
                بطاقات المراجعة السريعة
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {source.title} · {source.subject}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {loading && (
            <div className="py-14 flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-300">
              <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
              <p className="text-sm font-bold">جاري استخراج بطاقات ليلة الاختبار...</p>
            </div>
          )}

          {error && (
            <div className="rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-4 text-sm text-red-800 dark:text-red-300 flex items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadCards()}
                className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer shrink-0"
              >
                إعادة المحاولة
              </button>
            </div>
          )}

          {!loading && !error && cards.length > 0 && !completedAll && activeCard && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>المتبقي: {queue.length} بطاقات</span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    تم إتقان {knownCount} / {cards.length}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-blue-600 transition-all duration-300"
                    style={{ width: `${Math.round((knownCount / cards.length) * 100)}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className={`w-full min-h-[230px] rounded-3xl border-2 p-6 text-center flex flex-col items-center justify-center gap-3 transition-all cursor-pointer shadow-sm ${
                  flipped
                    ? "bg-gradient-to-br from-emerald-50 to-white dark:from-emerald-950/40 dark:to-slate-900 border-emerald-400 dark:border-emerald-700"
                    : "bg-gradient-to-br from-blue-50 to-white dark:from-blue-950/40 dark:to-slate-900 border-blue-200 dark:border-blue-800 hover:border-blue-400"
                }`}
              >
                <span
                  className={`px-3 py-1 rounded-full text-[11px] font-extrabold ${
                    flipped
                      ? "bg-emerald-600 text-white"
                      : "bg-blue-600 text-white"
                  }`}
                >
                  {flipped ? "الإجابة" : "السؤال / المفهوم"}
                </span>

                <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-line">
                  {flipped ? activeCard.back : activeCard.front}
                </p>

                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 pt-2">
                  {flipped ? "اضغط للعودة للسؤال" : "اضغط على البطاقة لكشف الإجابة"}
                </span>
              </button>

              {!flipped && activeCard.hint && (
                <div className="text-center">
                  {showHint ? (
                    <p className="text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl py-2 px-3 inline-block">
                      تلميح: {activeCard.hint}
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowHint(true)}
                      className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      عرض تلميح سريع؟
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleNeedsReview}
                  className="min-h-[48px] px-4 py-2.5 rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-800 dark:text-amber-300 text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>تحتاج مراجعة</span>
                </button>

                <button
                  type="button"
                  onClick={handleMarkKnown}
                  className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>أعرفها تماماً</span>
                </button>
              </div>
            </>
          )}

          {!loading && !error && completedAll && (
            <div className="py-8 text-center space-y-4">
              <span className="w-16 h-16 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Trophy className="w-8 h-8" />
              </span>
              <div className="space-y-1">
                <h4 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                  أحسنت! أتممت مراجعة جميع البطاقات
                </h4>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  أضفنا +20 نقطة XP إلى رصيدك لاستعدادك للاختبار.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQueue(cards.map((_, i) => i));
                  setKnownIds({});
                  setFlipped(false);
                }}
                className="min-h-[44px] px-6 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>إعادة الجولة</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. Interactive Visual Mind Map Modal (خريطة ذهنية تفاعلية للدرس)
 * ============================================================================ */
export function MindMapModal({
  isOpen,
  onClose,
  source,
  adminToken,
}: {
  isOpen: boolean;
  onClose: () => void;
  source: StudySourceInput | null;
  adminToken?: string | null;
}) {
  const [mindMap, setMindMap] = useState<MindMapResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadMindMap = async () => {
    if (!source) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/mind-map", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Client-Id": getClientId(),
          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        },
        body: JSON.stringify(source),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر رسم الخريطة الذهنية");
      setMindMap(data.mindMap || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && source) {
      void loadMindMap();
    }
  }, [isOpen, source?.title, source?.subject]);

  if (!isOpen || !source) return null;

  const branchStyles: Record<
    string,
    { card: string; badge: string; dot: string }
  > = {
    blue: {
      card: "border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/30",
      badge: "bg-blue-600 text-white",
      dot: "bg-blue-500",
    },
    emerald: {
      card: "border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30",
      badge: "bg-emerald-600 text-white",
      dot: "bg-emerald-500",
    },
    amber: {
      card: "border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30",
      badge: "bg-amber-600 text-white",
      dot: "bg-amber-500",
    },
    violet: {
      card: "border-violet-200 dark:border-violet-800 bg-violet-50/50 dark:bg-violet-950/30",
      badge: "bg-violet-600 text-white",
      dot: "bg-violet-500",
    },
    rose: {
      card: "border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/30",
      badge: "bg-rose-600 text-white",
      dot: "bg-rose-500",
    },
  };

  const handleSaveImage = () => {
    if (!mindMap) return;
    const pngUrl = renderMindMapToPngDataUrl(mindMap, source.subject);
    downloadDataUrlAsPng(pngUrl, `${mindMap.centralTopic}_خريطة_ذهنية`);
    setToast("تم حفظ الخريطة الذهنية كصورة عالية الجودة");
    setTimeout(() => setToast(null), 2600);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="خريطة ذهنية للدرس"
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
              <Network className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate">
                الخريطة الذهنية للدرس
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {source.title} · {source.subject}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {mindMap && (
              <button
                type="button"
                onClick={handleSaveImage}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>حفظ كصورة</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {toast && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{toast}</span>
            </div>
          )}

          {loading && (
            <div className="py-14 flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-300">
              <Loader2 className="w-8 h-8 animate-spin text-violet-600" />
              <p className="text-sm font-bold">جاري رسم الخريطة الذهنية وتنظيم الفروع...</p>
            </div>
          )}

          {error && (
            <div className="rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-4 text-sm text-red-800 dark:text-red-300 flex items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadMindMap()}
                className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer shrink-0"
              >
                إعادة المحاولة
              </button>
            </div>
          )}

          {!loading && !error && mindMap && (
            <div className="space-y-5">
              {/* Central Topic Node */}
              <div className="rounded-3xl bg-gradient-to-br from-[#3B82F6] to-[#1D4ED8] text-white p-5 text-center shadow-lg shadow-blue-500/20 space-y-1">
                <span className="text-[11px] font-bold text-blue-100">الفكرة المحورية</span>
                <h4 className="text-xl sm:text-2xl font-extrabold">{mindMap.centralTopic}</h4>
                <p className="text-xs sm:text-sm text-blue-100">{mindMap.subtitle}</p>
              </div>

              {/* Branches Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {mindMap.branches.map((branch, idx) => {
                  const st = branchStyles[branch.color] || branchStyles.blue;
                  return (
                    <div
                      key={idx}
                      className={`rounded-2xl border p-4 space-y-3 ${st.card}`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-7 h-7 rounded-xl text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums ${st.badge}`}
                        >
                          {idx + 1}
                        </span>
                        <h5 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
                          {branch.title}
                        </h5>
                      </div>

                      <ul className="space-y-2 pr-1">
                        {branch.subtopics.map((sub, sIdx) => (
                          <li
                            key={sIdx}
                            className="flex items-start gap-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed"
                          >
                            <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${st.dot}`} />
                            <span>{sub}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>

              {mindMap.takeaway && (
                <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-4 text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200">
                  <span className="text-emerald-700 dark:text-emerald-400">القاعدة الذهبية: </span>
                  {mindMap.takeaway}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. Timed Exam Simulator + Weakness Report Modal (محاكي الاختبار الفعلي)
 * ============================================================================ */
export function TimedExamModal({
  isOpen,
  onClose,
  source,
  adminToken,
  onRewardXp,
}: {
  isOpen: boolean;
  onClose: () => void;
  source: StudySourceInput | null;
  adminToken?: string | null;
  onRewardXp: (points: number, countAsSolved?: boolean) => void;
}) {
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [secondsLeft, setSecondsLeft] = useState(180); // 3 minutes for 5 questions
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startExam = async () => {
    if (!source) return;
    setLoading(true);
    setError(null);
    setAnswers({});
    setSubmitted(false);
    setSecondsLeft(180);
    setQuestions([]);

    try {
      const res = await fetch("/api/quiz", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Client-Id": getClientId(),
          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        },
        body: JSON.stringify({
          subject: source.subject,
          topic: source.title,
          sourceContent: source.content,
          count: 5,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تجهيز محاكي الاختبار");
      setQuestions(Array.isArray(data.questions) ? data.questions : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && source) {
      void startExam();
    }
  }, [isOpen, source?.title, source?.subject]);

  useEffect(() => {
    if (!isOpen || loading || error || submitted || questions.length === 0) return;
    if (secondsLeft <= 0) {
      handleFinishExam();
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => prev - 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, loading, error, submitted, questions.length, secondsLeft]);

  const handleFinishExam = () => {
    if (submitted) return;
    setSubmitted(true);
    const correctCount = questions.filter((q, i) => answers[i] === q.correctIndex).length;
    if (correctCount > 0) {
      onRewardXp(correctCount * 20, true);
    }
  };

  const weaknessStats = useMemo(() => {
    const map = new Map<string, { topic: string; total: number; wrong: number }>();
    questions.forEach((q, idx) => {
      const tag = (q.topicTag || source?.subject || "عام").trim();
      const entry = map.get(tag) || { topic: tag, total: 0, wrong: 0 };
      entry.total += 1;
      if (answers[idx] !== q.correctIndex) entry.wrong += 1;
      map.set(tag, entry);
    });
    return Array.from(map.values()).sort((a, b) => b.wrong - a.wrong);
  }, [questions, answers, source?.subject]);

  if (!isOpen || !source) return null;

  const correctTotal = questions.filter((q, i) => answers[i] === q.correctIndex).length;
  const scorePct =
    questions.length > 0 ? Math.round((correctTotal / questions.length) * 100) : 0;
  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="محاكي الاختبار الفعلي"
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Timer className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate">
                محاكي الاختبار بالمؤقت
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {source.title} · 5 أسئلة اختبارية
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {!loading && !error && questions.length > 0 && (
              <span
                className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold tabular-nums inline-flex items-center gap-1.5 ${
                  submitted
                    ? "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                    : secondsLeft <= 30
                    ? "bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 animate-pulse"
                    : "bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300"
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>
                  {mins}:{secs}
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {loading && (
            <div className="py-14 flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-300">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
              <p className="text-sm font-bold">جاري إعداد اختبار فعلي مع مؤقت وتقرير ضعف...</p>
            </div>
          )}

          {error && (
            <div className="rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-4 text-sm text-red-800 dark:text-red-300 flex items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void startExam()}
                className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer shrink-0"
              >
                إعادة المحاولة
              </button>
            </div>
          )}

          {submitted && questions.length > 0 && (
            <div className="rounded-2xl bg-gradient-to-br from-blue-50 to-emerald-50 dark:from-blue-950/40 dark:to-emerald-950/40 border border-blue-200 dark:border-blue-800 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h4 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
                    نتيجة المحاكي: {scorePct}%
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    أجبت إجابة صحيحة على {correctTotal} من {questions.length} أسئلة (+{correctTotal * 20} XP)
                  </p>
                </div>
                <span className="w-12 h-12 rounded-2xl bg-emerald-600 text-white font-extrabold text-base flex items-center justify-center tabular-nums">
                  {correctTotal}/{questions.length}
                </span>
              </div>

              <div className="space-y-2 pt-1">
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                  تقرير نقاط القوة والضعف:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {weaknessStats.map((w) => {
                    const needsFocus = w.wrong > 0;
                    return (
                      <div
                        key={w.topic}
                        className={`rounded-xl px-3 py-2 border text-xs flex items-center justify-between gap-2 ${
                          needsFocus
                            ? "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200"
                            : "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
                        }`}
                      >
                        <span className="font-bold inline-flex items-center gap-1.5">
                          {needsFocus ? (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{w.topic}</span>
                        </span>
                        <span className="font-extrabold">
                          {needsFocus ? `راجعها (${w.wrong} خطأ)` : "ممتاز"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {!loading &&
            !error &&
            questions.map((q, qIdx) => (
              <div
                key={qIdx}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400">
                    سؤال {qIdx + 1} · {q.topicTag || source.subject}
                  </span>
                </div>
                <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  {q.question}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {q.options.map((opt, oIdx) => {
                    const isSelected = answers[qIdx] === oIdx;
                    const isCorrect = q.correctIndex === oIdx;
                    let cls =
                      "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-blue-50";
                    if (submitted) {
                      if (isCorrect) {
                        cls =
                          "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 font-bold";
                      } else if (isSelected && !isCorrect) {
                        cls =
                          "border-red-400 bg-red-50 dark:bg-red-950/50 text-red-900 dark:text-red-200";
                      }
                    } else if (isSelected) {
                      cls =
                        "border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 font-bold";
                    }
                    return (
                      <button
                        key={oIdx}
                        type="button"
                        disabled={submitted}
                        onClick={() => setAnswers((p) => ({ ...p, [qIdx]: oIdx }))}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-right text-xs sm:text-sm cursor-pointer ${cls}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {submitted && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl">
                    <span className="font-bold text-slate-900 dark:text-slate-100">التوضيح: </span>
                    {q.explanation}
                  </p>
                )}
              </div>
            ))}
        </div>

        {!loading && !error && questions.length > 0 && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-3">
            {submitted ? (
              <>
                <span className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300">
                  تم تصحيح المحاكي وحفظ النقاط
                </span>
                <button
                  type="button"
                  onClick={() => void startExam()}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold cursor-pointer"
                >
                  اختبار جديد
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleFinishExam}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold cursor-pointer"
              >
                تسليم الاختبار الآن ({Object.keys(answers).length}/{questions.length})
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. Shareable WhatsApp Friend Challenge Modal (تحدي الأصدقاء عبر واتساب)
 * ============================================================================ */
export function FriendChallengeModal({
  isOpen,
  onClose,
  source,
  initialChallengeId,
  currentUid,
  playerName,
  adminToken,
  onGoogleSignIn,
  onRewardXp,
}: {
  isOpen: boolean;
  onClose: () => void;
  source?: StudySourceInput | null;
  initialChallengeId?: string | null;
  currentUid?: string;
  playerName: string;
  adminToken?: string | null;
  onGoogleSignIn?: () => void;
  onRewardXp: (points: number, countAsSolved?: boolean) => void;
}) {
  const [challenge, setChallenge] = useState<FriendChallenge | null>(null);
  const [attempts, setAttempts] = useState<ChallengeAttempt[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState("");

  const initChallenge = async (targetChallengeId?: string | null) => {
    setLoading(true);
    setError(null);
    setAnswers({});
    setSubmitted(false);

    try {
      if (targetChallengeId) {
        if (!currentUid) {
          throw new Error("AUTH_REQUIRED_CHALLENGE");
        }
        const loaded = await fetchFriendChallengeFromFirestore(targetChallengeId);
        if (!loaded) {
          throw new Error("لم يتم العثور على هذا التحدي. تأكد من الرابط أو رمز التحدي.");
        }
        setChallenge(loaded);
        const list = await fetchChallengeAttemptsFromFirestore(loaded.id).catch(() => []);
        setAttempts(list);
      } else {
        const subj = source?.subject || "عام";
        const title = source?.title || `تحدي ${subj}`;
        const res = await fetch("/api/quiz", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Client-Id": getClientId(),
            ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
          },
          body: JSON.stringify({
            subject: subj,
            topic: title,
            sourceContent: source?.content || "",
            count: 5,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "تعذر إنشاء التحدي");
        const questions: QuizQuestion[] = Array.isArray(data.questions) ? data.questions : [];
        const newId = `ch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

        if (currentUid) {
          const saved = await createFriendChallengeInFirestore({
            challengeId: newId,
            creatorUid: currentUid,
            creatorName: playerName || "طالب درسلي",
            title,
            subject: subj,
            questions,
          });
          setChallenge(saved);
        } else {
          setChallenge({
            id: newId,
            creatorUid: "local",
            creatorName: playerName || "طالب درسلي",
            title,
            subject: subj,
            questions,
            createdAt: new Date().toISOString(),
          });
        }
        setAttempts([]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "تعذر تحميل التحدي";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (initialChallengeId) {
      void initChallenge(initialChallengeId);
    } else if (source) {
      void initChallenge(null);
    }
  }, [isOpen, initialChallengeId, source?.title, source?.subject]);

  useEffect(() => {
    if (isOpen && currentUid && error === "AUTH_REQUIRED_CHALLENGE" && initialChallengeId) {
      void initChallenge(initialChallengeId);
    }
  }, [currentUid, isOpen, error, initialChallengeId]);

  if (!isOpen) return null;

  const shareUrl = challenge
    ? `${window.location.origin}${window.location.pathname}?challenge=${challenge.id}`
    : "";
  const whatsappText = challenge
    ? `تحدّي ذكاء من ${playerName || "صديقك"} في منصة درسلي! 🔥\nالموضوع: ${challenge.title} (${challenge.subject})\nأجب على 5 أسئلة وحاول تتجاوز نتيجتي:\n${shareUrl}`
    : "";
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleNativeShare = async () => {
    if (!challenge) return;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `تحدي درسلي: ${challenge.title}`,
          text: whatsappText,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyLink();
  };

  const handleSubmitAttempt = async () => {
    if (!challenge || submitted) return;
    const total = challenge.questions.length;
    const score = challenge.questions.filter(
      (q, i) => answers[i] === q.correctIndex
    ).length;
    setSubmitted(true);

    if (score > 0) {
      onRewardXp(score * 20, true);
    }

    if (currentUid && challenge.creatorUid !== "local") {
      try {
        await submitChallengeAttemptInFirestore({
          challengeId: challenge.id,
          uid: currentUid,
          playerName: playerName || "طالب درسلي",
          score,
          total,
        });
        const updatedAttempts = await fetchChallengeAttemptsFromFirestore(challenge.id);
        setAttempts(updatedAttempts);
      } catch {
        // Keep local result shown even if scoreboard fetch fails
      }
    }
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = joinCodeInput.trim();
    if (!raw) return;
    const match = raw.match(/challenge=([a-zA-Z0-9_-]+)/);
    const id = match ? match[1] : raw;
    void initChallenge(id);
  };

  const myScore = challenge
    ? challenge.questions.filter((q, i) => answers[i] === q.correctIndex).length
    : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تحدي الأصدقاء عبر واتساب"
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-orange-100 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate">
                تحدي الأصدقاء عبر واتساب
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {challenge
                  ? `${challenge.title} · أنشأه ${challenge.creatorName}`
                  : "شارك نفس الأسئلة مع ربعك وتنافسوا على المركز الأول"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {!initialChallengeId && !loading && (
            <form onSubmit={handleJoinByCode} className="flex items-center gap-2">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value)}
                placeholder="عندك رابط أو رمز تحدي من صديق؟ الصقه هنا..."
                className="flex-1 min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-bold cursor-pointer shrink-0"
              >
                انضمام
              </button>
            </form>
          )}

          {loading && (
            <div className="py-14 flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-300">
              <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
              <p className="text-sm font-bold">جاري تجهيز التحدي ومزامنة الأسئلة...</p>
            </div>
          )}

          {error && (
            <div className="rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-4 text-sm text-red-800 dark:text-red-300 space-y-3">
              <p>
                {error === "AUTH_REQUIRED_CHALLENGE"
                  ? "للدخول إلى رابط تحدي الأصدقاء السحابي وتسجيل نتيجتك أمام أصدقائك، سجّل دخولك بحساب Google أو ابدأ تحدياً فورياً هنا."
                  : error}
              </p>
              {error === "AUTH_REQUIRED_CHALLENGE" && (
                <div className="flex flex-wrap gap-2">
                  {onGoogleSignIn && (
                    <button
                      type="button"
                      onClick={onGoogleSignIn}
                      className="min-h-[38px] px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                    >
                      دخول بحساب Google
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void initChallenge(null)}
                    className="min-h-[38px] px-4 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold cursor-pointer"
                  >
                    ابدأ تحدياً فورياً بدون تسجيل
                  </button>
                </div>
              )}
            </div>
          )}

          {!loading && !error && challenge && (
            <>
              {/* WhatsApp Share & Copy Link Box */}
              <div className="rounded-2xl bg-gradient-to-l from-emerald-50 to-orange-50 dark:from-emerald-950/40 dark:to-orange-950/30 border border-emerald-200 dark:border-emerald-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-orange-500" />
                    <span>تحدَّ أصدقاءك بهذه الأسئلة الخمسة!</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                    رمز التحدي: {challenge.id}
                  </span>
                </div>
                {challenge.creatorUid === "local" && (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold">
                    تحدي فوري محلي: لمزامنة الرابط سحابياً ومنافسة أصدقائك من أجهزتهم، يمكنك تسجيل الدخول بحساب Google من صفحة حسابي.
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-xs"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>إرسال عبر واتساب</span>
                  </a>

                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? "تم نسخ الرابط" : "نسخ الرابط"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleNativeShare}
                    aria-label="مشاركة الرابط"
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Challenge Questions */}
              <div className="space-y-4">
                {challenge.questions.map((q, qIdx) => (
                  <div
                    key={qIdx}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                  >
                    <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                      {qIdx + 1}. {q.question}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, oIdx) => {
                        const isSelected = answers[qIdx] === oIdx;
                        const isCorrect = q.correctIndex === oIdx;
                        let cls =
                          "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-orange-50";
                        if (submitted) {
                          if (isCorrect) {
                            cls =
                              "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 font-bold";
                          } else if (isSelected && !isCorrect) {
                            cls =
                              "border-red-400 bg-red-50 dark:bg-red-950/50 text-red-900 dark:text-red-200";
                          }
                        } else if (isSelected) {
                          cls =
                            "border-orange-500 bg-orange-50 dark:bg-orange-950/50 text-orange-900 dark:text-orange-200 font-bold";
                        }
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            disabled={submitted}
                            onClick={() => setAnswers((p) => ({ ...p, [qIdx]: oIdx }))}
                            className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-right text-xs sm:text-sm cursor-pointer ${cls}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {submitted && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl">
                        <span className="font-bold">التوضيح: </span>
                        {q.explanation}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {/* Challenge Live Scoreboard */}
              {(submitted || attempts.length > 0) && (
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Award className="w-4 h-4 text-orange-500" />
                      <span>جدول نتائج الأصدقاء</span>
                    </h4>
                    {submitted && (
                      <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        نتيجتك: {myScore}/{challenge.questions.length}
                      </span>
                    )}
                  </div>

                  {attempts.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      أنت أول المتسابقين! شارك الرابط مع أصدقائك لترى نتائجهم هنا.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {attempts.map((a, idx) => (
                        <div
                          key={a.id}
                          className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between border ${
                            a.uid === currentUid
                              ? "bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-700"
                              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                            <span className="w-6 h-6 rounded-full bg-orange-500 text-white text-xs flex items-center justify-center tabular-nums">
                              {idx + 1}
                            </span>
                            <span>{a.playerName}</span>
                          </div>
                          <span className="text-xs sm:text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {a.score} / {a.total}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {!loading && !error && challenge && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-3">
            {submitted ? (
              <>
                <span className="text-xs sm:text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  درجتك المسجلة: {myScore} من {challenge.questions.length} (+{myScore * 20} XP)
                </span>
                <button
                  type="button"
                  onClick={() => void initChallenge(null)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs sm:text-sm font-bold cursor-pointer"
                >
                  إنشاء تحدٍ جديد
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleSubmitAttempt}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-extrabold cursor-pointer"
              >
                اعتماد إجاباتي وتسجيل نتيجتي
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
