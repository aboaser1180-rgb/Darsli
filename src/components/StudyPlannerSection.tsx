import {
  CalendarDays,
  Check,
  Clock,
  FileText,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { SUBJECTS } from "../data/initialData";
import {
  createStudyPlanInFirestore,
  deleteStudyPlanInFirestore,
  fetchStudyPlansFromFirestore,
  toggleStudyPlanTaskInFirestore,
} from "../services/firestoreService";
import type { SavedFile, StudyPlanDoc } from "../types";
import { getClientId } from "../utils/clientIdentity";

interface ExamDraft {
  id: string;
  subject: string;
  examDate: string;
  notes: string;
}

interface StudyPlannerSectionProps {
  currentUid?: string;
  adminToken?: string | null;
  savedFiles: SavedFile[];
  onOpenSavedFile: (fileId: string) => void;
  onRewardXp: (points: number, countAsSolved?: boolean) => void;
}

function defaultUpcomingDate(daysAhead = 5): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

const GUEST_PLANS_KEY = "darsli_guest_study_plans_v1";

function loadGuestPlans(): StudyPlanDoc[] {
  try {
    const raw = localStorage.getItem(GUEST_PLANS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveGuestPlans(plans: StudyPlanDoc[]) {
  try {
    localStorage.setItem(GUEST_PLANS_KEY, JSON.stringify(plans.slice(0, 15)));
  } catch {
    // Ignore storage quota errors
  }
}

export function StudyPlannerSection({
  currentUid,
  adminToken,
  savedFiles,
  onOpenSavedFile,
  onRewardXp,
}: StudyPlannerSectionProps) {
  const [plans, setPlans] = useState<StudyPlanDoc[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [showBuilder, setShowBuilder] = useState(false);

  const [exams, setExams] = useState<ExamDraft[]>([
    {
      id: "ex_1",
      subject: "الرياضيات",
      examDate: defaultUpcomingDate(4),
      notes: "مراجعة القوانين وحل مسائل تدريبية",
    },
  ]);
  const [dailyHours, setDailyHours] = useState<number>(2);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUid) {
      setPlans(loadGuestPlans());
      setLoadingPlans(false);
      return;
    }
    setLoadingPlans(true);
    fetchStudyPlansFromFirestore(currentUid)
      .then((list) => setPlans(list))
      .catch(() => {})
      .finally(() => setLoadingPlans(false));
  }, [currentUid]);

  const handleAddExamRow = () => {
    if (exams.length >= 6) return;
    setExams((prev) => [
      ...prev,
      {
        id: `ex_${Date.now()}`,
        subject: SUBJECTS[prev.length % SUBJECTS.length] || "عام",
        examDate: defaultUpcomingDate(5 + prev.length),
        notes: "",
      },
    ]);
  };

  const handleGeneratePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (generating) return;
    setGenerating(true);
    setError(null);

    try {
      const res = await fetch("/api/study-plan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Client-Id": getClientId(),
          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        },
        body: JSON.stringify({
          exams,
          dailyHours,
          savedFilesSummary: savedFiles.slice(0, 25).map((f) => ({
            id: f.id,
            title: f.title,
            subject: f.subject,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر إنشاء جدول المذاكرة");

      const generated = data.plan || {};
      const nowIso = new Date().toISOString();
      const newPlan: StudyPlanDoc = {
        id: `plan_${Date.now()}`,
        ownerId: currentUid || "local",
        title: String(generated.title || "خطة المذاكرة الذكية"),
        examDate: String(generated.examDate || exams[0]?.examDate || defaultUpcomingDate(5)),
        days: Array.isArray(generated.days) ? generated.days : [],
        completedTaskIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setPlans((prev) => {
        const updated = [newPlan, ...prev];
        if (!currentUid) saveGuestPlans(updated);
        return updated;
      });
      setShowBuilder(false);
      onRewardXp(15, false);

      if (currentUid) {
        await createStudyPlanInFirestore(currentUid, newPlan).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ أثناء إنشاء الخطة");
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleTask = async (plan: StudyPlanDoc, taskId: string) => {
    const exists = plan.completedTaskIds.includes(taskId);
    const nextCompleted = exists
      ? plan.completedTaskIds.filter((id) => id !== taskId)
      : [...plan.completedTaskIds, taskId];

    setPlans((prev) => {
      const updated = prev.map((p) =>
        p.id === plan.id ? { ...p, completedTaskIds: nextCompleted } : p
      );
      if (!currentUid) saveGuestPlans(updated);
      return updated;
    });

    if (!exists) {
      onRewardXp(5, false);
    }

    if (currentUid) {
      await toggleStudyPlanTaskInFirestore(currentUid, plan.id, nextCompleted).catch(
        () => {}
      );
    }
  };

  const handleDeletePlan = async (planId: string) => {
    setPlans((prev) => {
      const updated = prev.filter((p) => p.id !== planId);
      if (!currentUid) saveGuestPlans(updated);
      return updated;
    });
    if (currentUid) {
      await deleteStudyPlanInFirestore(currentUid, planId).catch(() => {});
    }
  };

  return (
    <section id="smart-study-planner" className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <CalendarDays className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            <span>مخطط المذاكرة الذكي</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            رتب مواعيد اختباراتك ليصمم لك درسلي جدولاً يومياً مرتبطاً بملفاتك المحفوظة
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowBuilder((s) => !s)}
          className="min-h-[42px] px-4 py-2 rounded-full bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{showBuilder ? "إغلاق النموذج" : "خطة جديدة"}</span>
        </button>
      </div>

      {/* Plan Builder Form */}
      {(showBuilder || (!loadingPlans && plans.length === 0)) && (
        <form
          onSubmit={handleGeneratePlan}
          className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-100/90 dark:border-slate-800 p-5 space-y-4 shadow-[0_8px_24px_rgba(37,99,235,0.06)]"
        >
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
              أضف مواد وتواريخ اختباراتك القادمة
            </h3>
            <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
              <Clock className="w-4 h-4 text-blue-600" />
              <select
                aria-label="ساعات المذاكرة اليومية"
                value={dailyHours}
                onChange={(e) => setDailyHours(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
              >
                <option value={1}>ساعة يومياً</option>
                <option value={2}>ساعتان يومياً</option>
                <option value={3}>3 ساعات يومياً</option>
                <option value={4}>4 ساعات يومياً</option>
              </select>
            </div>
          </div>

          <div className="space-y-3">
            {exams.map((ex, idx) => (
              <div
                key={ex.id}
                className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
              >
                <select
                  aria-label={`مادة الاختبار ${idx + 1}`}
                  value={ex.subject}
                  onChange={(e) =>
                    setExams((prev) =>
                      prev.map((item) =>
                        item.id === ex.id ? { ...item, subject: e.target.value } : item
                      )
                    )
                  }
                  className="sm:col-span-3 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-bold"
                >
                  {SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>

                <input
                  type="date"
                  aria-label={`تاريخ الاختبار ${idx + 1}`}
                  value={ex.examDate}
                  onChange={(e) =>
                    setExams((prev) =>
                      prev.map((item) =>
                        item.id === ex.id ? { ...item, examDate: e.target.value } : item
                      )
                    )
                  }
                  className="sm:col-span-3 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-bold"
                />

                <input
                  type="text"
                  value={ex.notes}
                  onChange={(e) =>
                    setExams((prev) =>
                      prev.map((item) =>
                        item.id === ex.id ? { ...item, notes: e.target.value } : item
                      )
                    )
                  }
                  placeholder="الدروس المطلوبة أو ملاحظات..."
                  className="sm:col-span-5 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
                />

                {exams.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setExams((prev) => prev.filter((item) => item.id !== ex.id))
                    }
                    aria-label="حذف المادة"
                    className="sm:col-span-1 min-h-[38px] rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-3 text-xs font-bold text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleAddExamRow}
              disabled={exams.length >= 6}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مادة أخرى</span>
            </button>

            <button
              type="submit"
              disabled={generating}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري تصميم جدولك...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>إنشاء خطة المذاكرة الذكية</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {loadingPlans && (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-6 flex items-center justify-center gap-2.5 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          <span>جاري تحميل خطط المذاكرة المحفوظة...</span>
        </div>
      )}

      {/* Existing Saved Plans */}
      {plans.map((plan) => {
        const allTasks = plan.days.flatMap((d) => d.tasks || []);
        const doneCount = allTasks.filter((t) =>
          plan.completedTaskIds.includes(t.id)
        ).length;
        const pct =
          allTasks.length > 0 ? Math.round((doneCount / allTasks.length) * 100) : 0;

        return (
          <article
            key={plan.id}
            className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-100/90 dark:border-slate-800 p-5 space-y-4 shadow-[0_8px_24px_rgba(37,99,235,0.05)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  {plan.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  أقرب اختبار: {plan.examDate} · الإنجاز: {doneCount} / {allTasks.length} مهمة ({pct}%)
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleDeletePlan(plan.id)}
                aria-label="حذف الخطة"
                className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-blue-600 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="space-y-3">
              {plan.days.map((day) => (
                <div
                  key={day.dayIndex}
                  className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-extrabold text-blue-700 dark:text-blue-400">
                      {day.dayLabel} ({day.dateIso})
                    </span>
                    <span className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {day.focusSummary}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {day.tasks.map((task) => {
                      const checked = plan.completedTaskIds.includes(task.id);
                      const hasValidLink =
                        Boolean(task.linkedFileId) &&
                        savedFiles.some((f) => f.id === task.linkedFileId);
                      return (
                        <div
                          key={task.id}
                          className={`rounded-xl px-3.5 py-2.5 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 transition-colors ${
                            checked
                              ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800"
                              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void handleToggleTask(plan, task.id)}
                            className="flex items-start gap-2.5 text-right flex-1 cursor-pointer"
                          >
                            <span
                              className={`w-5 h-5 mt-0.5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                checked
                                  ? "bg-emerald-600 border-emerald-600 text-white"
                                  : "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800"
                              }`}
                            >
                              {checked && <Check className="w-3.5 h-3.5" />}
                            </span>
                            <div className="space-y-0.5">
                              <div
                                className={`text-xs sm:text-sm font-bold ${
                                  checked
                                    ? "line-through text-slate-500 dark:text-slate-400"
                                    : "text-slate-900 dark:text-slate-100"
                                }`}
                              >
                                {task.subject}: {task.topic}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                المدة المقترحة: {task.durationMinutes} دقيقة
                              </div>
                            </div>
                          </button>

                          {hasValidLink && task.linkedFileId && (
                            <button
                              type="button"
                              onClick={() => onOpenSavedFile(task.linkedFileId!)}
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-[11px] font-bold inline-flex items-center gap-1.5 hover:bg-blue-100 cursor-pointer shrink-0"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>{task.linkedFileTitle || "فتح من مصادرك"}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </article>
        );
      })}
    </section>
  );
}
