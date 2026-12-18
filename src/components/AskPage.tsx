import {
  AlertCircle,
  ArrowLeft,
  BookmarkPlus,
  BookOpen,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileCheck2,
  FileText,
  Globe,
  GraduationCap,
  HelpCircle,
  Image as ImageIcon,
  Info,
  Layers,
  Loader2,
  MessageCircle,
  Mic,
  Network,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Square,
  Timer,
  Trophy,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { SUBJECTS } from "../data/initialData";
import { getClientId } from "../utils/clientIdentity";
import {
  buildLessonStudyCanvases,
  exportCanvasesAsImages,
  exportCanvasesAsPdf,
  shareCanvasesOrText,
} from "../utils/studyExporter";
import { LessonChatModal } from "./LessonChatModal";
import {
  FlashcardsModal,
  FriendChallengeModal,
  MindMapModal,
  TimedExamModal,
  type StudySourceInput,
} from "./StudyToolsModals";
import type {
  AnswerStyle,
  AskMode,
  AskResult,
  ExamResult,
  FileCategory,
  HomeworkCheckResult,
  PageId,
} from "../types";

interface AskPageProps {
  initialQuestion?: string;
  adminToken?: string | null;
  currentUid?: string;
  playerName?: string;
  onClearInitialQuestion: () => void;
  onSaveToSources: (params: {
    title: string;
    subject: string;
    category: FileCategory;
    content: string;
  }) => void;
  onRewardXp: (points: number, countAsSolved?: boolean) => void;
  onNavigate: (page: PageId) => void;
}

interface AttachedImage {
  name: string;
  mimeType: string;
  base64: string;
  previewUrl: string;
}

interface AttachedDocument {
  name: string;
  mimeType: string;
  base64: string;
}

const ANSWER_STYLES: AnswerStyle[] = [
  "شرح الحل خطوة بخطوة",
  "إجابة مختصرة ومركزة",
  "شرح مع أمثلة تطبيقية",
];

function fileToBase64(file: File): Promise<{ base64: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIdx = result.indexOf(",");
      resolve({
        base64: commaIdx >= 0 ? result.slice(commaIdx + 1) : result,
        previewUrl: result,
      });
    };
    reader.onerror = () => reject(new Error("تعذر قراءة الملف"));
    reader.readAsDataURL(file);
  });
}

async function compressImageToBase64(
  file: File
): Promise<{ base64: string; previewUrl: string; mimeType: string }> {
  const raw = await fileToBase64(file);
  if (file.size <= 220 * 1024) {
    return { ...raw, mimeType: file.type || "image/jpeg" };
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = raw.previewUrl;
    });
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ...raw, mimeType: file.type || "image/jpeg" };
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const compressedUrl = canvas.toDataURL("image/jpeg", 0.82);
    const commaIdx = compressedUrl.indexOf(",");
    return {
      base64: commaIdx >= 0 ? compressedUrl.slice(commaIdx + 1) : compressedUrl,
      previewUrl: compressedUrl,
      mimeType: "image/jpeg",
    };
  } catch {
    return { ...raw, mimeType: file.type || "image/jpeg" };
  }
}

export function AskPage({
  initialQuestion = "",
  adminToken = null,
  currentUid,
  playerName = "طالب درسلي",
  onClearInitialQuestion,
  onSaveToSources,
  onRewardXp,
  onNavigate: _onNavigate,
}: AskPageProps) {
  const [mode, setMode] = useState<AskMode>("summarize");
  const [answerStyle, setAnswerStyle] = useState<AnswerStyle>("شرح الحل خطوة بخطوة");
  const [subject, setSubject] = useState<string>("عام");
  const [question, setQuestion] = useState<string>(initialQuestion);
  const [checkOriginalQuestion, setCheckOriginalQuestion] = useState<string>("");
  const [attachedImage, setAttachedImage] = useState<AttachedImage | null>(null);
  const [attachedDocument, setAttachedDocument] = useState<AttachedDocument | null>(null);
  const [attachedFileText, setAttachedFileText] = useState<{ name: string; text: string } | null>(null);
  const [askLoading, setAskLoading] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [askResult, setAskResult] = useState<AskResult | null>(null);
  const [checkResult, setCheckResult] = useState<HomeworkCheckResult | null>(null);
  const [savedMain, setSavedMain] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [lessonChatOpen, setLessonChatOpen] = useState(false);
  const [studyToolModal, setStudyToolModal] = useState<
    null | { type: "flashcards" | "mindmap" | "exam" | "challenge"; source: StudySourceInput }
  >(null);

  const [showRecorder, setShowRecorder] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [lectureNotes, setLectureNotes] = useState("");
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const timerRef = useRef<number | null>(null);

  const [examQuestion, setExamQuestion] = useState("");
  const [examImages, setExamImages] = useState<AttachedImage[]>([]);
  const [examLoading, setExamLoading] = useState(false);
  const [examError, setExamError] = useState<string | null>(null);
  const [examResult, setExamResult] = useState<ExamResult | null>(null);
  const [savedExam, setSavedExam] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const examInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialQuestion) {
      setQuestion(initialQuestion);
      setMode("solve");
      onClearInitialQuestion();
    }
  }, [initialQuestion, onClearInitialQuestion]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recognitionRef.current) recognitionRef.current.stop();
    };
  }, []);

  const handleImagePick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    try {
      const { base64, previewUrl, mimeType } = await compressImageToBase64(file);
      setAttachedImage({
        name: file.name,
        mimeType,
        base64,
        previewUrl,
      });
      setAskError(null);
    } catch {
      setAskError("تعذر قراءة الصورة المختارة.");
    }
  };

  const handleFilePick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (file.type.startsWith("image/")) {
      await handleImagePick(files);
      return;
    }
    if (
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf")
    ) {
      try {
        const { base64 } = await fileToBase64(file);
        setAttachedDocument({
          name: file.name,
          mimeType: "application/pdf",
          base64,
        });
        setAskError(null);
      } catch {
        setAskError("تعذر قراءة ملف الـ PDF المختار.");
      }
      return;
    }
    try {
      const text = await file.text();
      setAttachedFileText({ name: file.name, text });
      setAskError(null);
    } catch {
      setAskError("تعذر قراءة الملف. جرّب ملف PDF أو ملفاً نصياً أو صورة للدرس.");
    }
  };

  const handleAskSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (askLoading) return;
    if (
      !question.trim() &&
      !checkOriginalQuestion.trim() &&
      !attachedImage &&
      !attachedDocument &&
      !attachedFileText
    ) {
      setAskError(
        mode === "check"
          ? "اكتب خطوات حلك أو صوّر دفترك ليتم تصحيحه."
          : "يرجى كتابة سؤالك أو رفع ملف PDF أو صورة للدرس أولاً."
      );
      return;
    }

    setAskLoading(true);
    setAskError(null);
    setSavedMain(false);

    try {
      if (mode === "check") {
        const response = await fetch("/api/check-homework", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Client-Id": getClientId(),
            ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
          },
          body: JSON.stringify({
            subject,
            questionText: checkOriginalQuestion,
            studentAttemptText: question || attachedFileText?.text || "",
            imageBase64: attachedImage?.base64 || "",
            imageMimeType: attachedImage?.mimeType || "image/jpeg",
            documentBase64: attachedDocument?.base64 || "",
            documentMimeType: attachedDocument?.mimeType || "application/pdf",
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "تعذر تصحيح الواجب");
        }
        setAskResult(null);
        setCheckResult(data);
        onRewardXp(30, true);
      } else {
        const response = await fetch("/api/ask", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Client-Id": getClientId(),
            ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
          },
          body: JSON.stringify({
            mode,
            answerStyle,
            subject,
            question,
            fileText: attachedFileText?.text || "",
            imageBase64: attachedImage?.base64 || "",
            imageMimeType: attachedImage?.mimeType || "image/jpeg",
            documentBase64: attachedDocument?.base64 || "",
            documentMimeType: attachedDocument?.mimeType || "application/pdf",
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "تعذر إتمام الطلب");
        }
        setCheckResult(null);
        setAskResult(data);
        onRewardXp(25, true);
      }
    } catch (err) {
      setAskError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setAskLoading(false);
    }
  };

  const handleSaveAskResult = () => {
    if (checkResult) {
      const checkContent = [
        checkResult.extractedProblem ? `المسألة:\n${checkResult.extractedProblem}` : "",
        `الدرجة التقديرية: ${checkResult.overallScore}%`,
        ...checkResult.stepsFeedback.map(
          (s, idx) =>
            `${idx + 1}. ${s.stepLabel} (${s.status === "correct" ? "صحيحة" : s.status === "missing" ? "خطوة ناقصة" : "تحتاج تصحيح"})\nحلك: ${s.studentWork}\nالتقييم: ${s.feedback}${s.correction ? `\nالتصحيح: ${s.correction}` : ""}`
        ),
        `نصيحة المعلم: ${checkResult.summaryTip}`,
      ]
        .filter(Boolean)
        .join("\n\n");

      onSaveToSources({
        title: checkResult.title || "تصحيح دفتري",
        subject,
        category: "واجب",
        content: checkContent,
      });
      setSavedMain(true);
      return;
    }
    if (!askResult) return;
    const formattedContent = [
      mode === "summarize" && askResult.extractedText
        ? `ملخص المحتوى:\n${askResult.extractedText}`
        : "",
      ...askResult.steps.map((s, idx) => `${idx + 1}- ${s.stepTitle}:\n${s.explanation}`),
      askResult.predictedQuestions?.length
        ? `توقع أسئلة الاختبار وإجاباتها:\n${askResult.predictedQuestions
            .map(
              (q, i) =>
                `س${i + 1}: ${q.question}\nالإجابة الصحيحة: ${q.correctAnswer}\nالتوضيح: ${q.explanation}`
            )
            .join("\n\n")}`
        : "",
      askResult.finalAnswer ? `الخلاصة النهائية:\n${askResult.finalAnswer}` : "",
      askResult.keyIdea ? `ملاحظات والفكرة الأساسية:\n${askResult.keyIdea}` : "",
      askResult.quickSummary?.length
        ? `ملخص سريع للدرس:\n${askResult.quickSummary.map((s) => `• ${s}`).join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    onSaveToSources({
      title: askResult.title || (mode === "summarize" ? "ملخص درس" : "حل واجب"),
      subject,
      category: mode === "summarize" ? "ملخص" : "واجب",
      content: formattedContent,
    });
    setSavedMain(true);
  };

  const showTempExportNotice = (msg: string) => {
    setExportNotice(msg);
    setTimeout(() => setExportNotice(null), 3000);
  };

  const handleExportLessonImages = () => {
    if (!askResult) return;
    const canvases = buildLessonStudyCanvases(askResult, subject);
    if (exportCanvasesAsImages(canvases, askResult.title || "حل_الواجب")) {
      showTempExportNotice(`تم حفظ الحل كـ ${canvases.length} صورة مرتبة`);
    }
  };

  const handleExportLessonPdf = () => {
    if (!askResult) return;
    const canvases = buildLessonStudyCanvases(askResult, subject);
    if (exportCanvasesAsPdf(canvases, askResult.title || "حل_الواجب")) {
      showTempExportNotice(`تم تجهيز ملف PDF من ${canvases.length} صفحات للطباعة والحفظ`);
    }
  };

  const handleShareLesson = async () => {
    if (!askResult) return;
    const canvases = buildLessonStudyCanvases(askResult, subject);
    const outcome = await shareCanvasesOrText({
      canvases,
      title: askResult.title || "حل الواجب",
      textSummary: `${askResult.title}\n\n${askResult.finalAnswer}\n\nالفكرة الأساسية: ${askResult.keyIdea}`,
      asPdf: false,
      filenameBase: askResult.title || "حل_الواجب",
    });
    if (outcome === "shared") showTempExportNotice("تمت مشاركة الحل بنجاح");
    else if (outcome === "copied") showTempExportNotice("تم نسخ ملخص الحل للمشاركة");
    else showTempExportNotice("تم تحميل صور الحل للمشاركة");
  };

  const lessonContextForChat = useMemo(() => {
    const parts: string[] = [];
    if (askResult) {
      parts.push(`عنوان الدرس: ${askResult.title}`);
      if (askResult.extractedText) parts.push(`نص الدرس:\n${askResult.extractedText}`);
      if (askResult.steps?.length) {
        parts.push(
          `أفكار الشرح:\n${askResult.steps.map((s) => `${s.stepTitle}: ${s.explanation}`).join("\n\n")}`
        );
      }
      if (askResult.finalAnswer) parts.push(`الخلاصة: ${askResult.finalAnswer}`);
      if (askResult.keyIdea) parts.push(`الفكرة الأساسية: ${askResult.keyIdea}`);
      if (askResult.quickSummary?.length) {
        parts.push(`الملخص السريع:\n${askResult.quickSummary.join("\n")}`);
      }
    } else if (attachedFileText?.text) {
      parts.push(attachedFileText.text);
    } else if (question.trim()) {
      parts.push(question.trim());
    }
    return parts.join("\n\n");
  }, [askResult, attachedFileText, question]);

  const toggleRecording = () => {
    if (isRecording) {
      setIsRecording(false);
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recognitionRef.current) recognitionRef.current.stop();
      return;
    }

    setIsRecording(true);
    setRecordSeconds(0);
    timerRef.current = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);

    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (SpeechRecognitionCtor) {
      try {
        const rec = new SpeechRecognitionCtor() as {
          lang: string;
          continuous: boolean;
          interimResults: boolean;
          onresult: (event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
          onerror: () => void;
          start: () => void;
          stop: () => void;
        };
        rec.lang = "ar-SA";
        rec.continuous = true;
        rec.interimResults = false;
        rec.onresult = (event) => {
          const parts: string[] = [];
          for (let i = 0; i < event.results.length; i++) {
            parts.push(event.results[i][0].transcript);
          }
          setLectureNotes((prev) => `${prev ? prev + " " : ""}${parts.join(" ")}`.trim());
        };
        rec.onerror = () => {};
        rec.start();
        recognitionRef.current = rec;
      } catch {}
    }
  };

  const applyLectureToAsk = () => {
    setMode("summarize");
    setQuestion(
      lectureNotes.trim() || "لخّص لي النقاط الرئيسية في هذه المحاضرة بشكل مرتب مع أمثلة."
    );
    setShowRecorder(false);
    setIsRecording(false);
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (recognitionRef.current) recognitionRef.current.stop();
  };

  const handleExamImagesPick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const next: AttachedImage[] = [];
    for (const file of Array.from(files).slice(0, 4 - examImages.length)) {
      try {
        const { base64, previewUrl, mimeType } = await compressImageToBase64(file);
        next.push({
          name: file.name,
          mimeType,
          base64,
          previewUrl,
        });
      } catch {}
    }
    setExamImages((prev) => [...prev, ...next].slice(0, 4));
    setExamError(null);
  };

  const handleExamSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (examLoading) return;
    if (!examQuestion.trim() && examImages.length === 0) {
      setExamError("اكتب سؤال الاختبار أو ارفع صورة للاختبار أولاً.");
      return;
    }

    setExamLoading(true);
    setExamError(null);
    setSavedExam(false);

    try {
      const response = await fetch("/api/solve-exam", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Client-Id": getClientId(),
          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        },
        body: JSON.stringify({
          question: examQuestion,
          subject,
          images: examImages.map((img) => ({ base64: img.base64, mimeType: img.mimeType })),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "تعذر حل الاختبار");
      }
      setExamResult(data);
      onRewardXp(35, true);
    } catch (err) {
      setExamError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setExamLoading(false);
    }
  };

  const handleSaveExamResult = () => {
    if (!examResult) return;
    const text = [
      examResult.extractedQuestions ? `الأسئلة:\n${examResult.extractedQuestions}` : "",
      ...examResult.solutions.map(
        (s) => `${s.questionLabel}\n${s.steps}\nالإجابة الصحيحة: ${s.correctAnswer}`
      ),
      `نصيحة الاختبار: ${examResult.examTip}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    onSaveToSources({
      title: examResult.examTitle || "حل أسئلة اختبار",
      subject,
      category: "اختبار",
      content: text,
    });
    setSavedExam(true);
  };

  const handleClearContent = () => {
    setQuestion("");
    setCheckOriginalQuestion("");
    setAttachedImage(null);
    setAttachedDocument(null);
    setAttachedFileText(null);
    setAskResult(null);
    setCheckResult(null);
    setAskError(null);
  };

  const currentLessonSource: StudySourceInput = useMemo(
    () => ({
      title: askResult?.title || `درس ${subject}`,
      subject,
      content: lessonContextForChat || question || subject,
    }),
    [askResult?.title, subject, lessonContextForChat, question]
  );

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Hidden File Inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleImagePick(e.target.files)}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleImagePick(e.target.files)}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf,.txt,.md,.cpp,.c,.py,.js,.ts,.html,.css,image/*"
        className="hidden"
        onChange={(e) => handleFilePick(e.target.files)}
      />
      <input
        ref={examInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleExamImagesPick(e.target.files)}
      />

      {/* Top Quick Translate Toggle + Instant Smart Chat Button */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMode((prev) => (prev === "translate" ? "solve" : "translate"))}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-2xl border text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              mode === "translate"
                ? "bg-blue-600 text-white border-blue-600"
                : "bg-white dark:bg-slate-900 border-blue-100 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-blue-50"
            }`}
          >
            <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className={mode === "translate" ? "text-white" : ""}>ترجمة</span>
          </button>

          <button
            type="button"
            onClick={() => setLessonChatOpen(true)}
            className="min-h-[40px] px-3.5 py-1.5 rounded-2xl bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>المحادثة الذكية</span>
          </button>
        </div>

        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
          {mode === "translate" ? "وضع الترجمة العلمية" : "مساعد الأسئلة والاختبارات"}
        </span>
      </div>

      <div className="text-center space-y-1.5">
        <div className="inline-flex items-center justify-center gap-3">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-slate-100">
            اكتب سؤالك
          </h1>
          <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#3B82F6] to-[#1D4ED8] text-white flex items-center justify-center shadow-md shadow-blue-500/25">
            <HelpCircle className="w-6 h-6" />
          </span>
        </div>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 font-medium">
          احصل على إجابة دقيقة وسريعة
        </p>
      </div>

      {/* Segmented Pill Mode Toggle: لخّص درس / حل الواجب / صحّح حلي */}
      <div className="rounded-full bg-white dark:bg-slate-900 p-1.5 border border-blue-100 dark:border-slate-800 shadow-[0_6px_24px_rgba(37,99,235,0.06)] grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => setMode("summarize")}
          className={`min-h-[46px] px-2.5 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
            mode === "summarize"
              ? "bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] text-white shadow-sm"
              : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span>لخّص درس</span>
        </button>

        <button
          type="button"
          onClick={() => setMode("solve")}
          className={`min-h-[46px] px-2.5 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
            mode === "solve"
              ? "bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] text-white shadow-sm"
              : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <Clock className="w-4 h-4 shrink-0" />
          <span>حل الواجب</span>
        </button>

        <button
          type="button"
          onClick={() => setMode("check")}
          className={`min-h-[46px] px-2.5 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
            mode === "check"
              ? "bg-gradient-to-l from-emerald-500 to-teal-600 text-white shadow-sm"
              : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <FileCheck2 className="w-4 h-4 shrink-0" />
          <span>صحّح حلي</span>
        </button>
      </div>

      {/* Answer Style & Subject Selectors */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="space-y-1.5">
          <label
            htmlFor="answer-style"
            className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 px-1"
          >
            <GraduationCap className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span>طريقة الإجابة</span>
          </label>
          <select
            id="answer-style"
            value={answerStyle}
            onChange={(e) => setAnswerStyle(e.target.value as AnswerStyle)}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl border border-blue-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {ANSWER_STYLES.map((style) => (
              <option key={style} value={style}>
                {style}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="subject-select"
            className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 px-1"
          >
            <Globe className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span>المادة الدراسية</span>
          </label>
          <select
            id="subject-select"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl border border-blue-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {SUBJECTS.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Question Input + 3 Media Buttons Card */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-100/90 dark:border-slate-800 shadow-[0_8px_28px_rgba(37,99,235,0.06)] dark:shadow-none p-4 sm:p-6 space-y-4">
        <form onSubmit={handleAskSubmit} className="space-y-4">
          {mode === "check" && (
            <input
              type="text"
              value={checkOriginalQuestion}
              onChange={(e) => setCheckOriginalQuestion(e.target.value)}
              placeholder="نص السؤال الأصلي (اختياري إذا كان ظاهراً في صورة الدفتر)..."
              className="w-full min-h-[44px] px-4 py-2 rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          )}

          <label htmlFor="main-question-box" className="sr-only">
            اكتب سؤالك هنا
          </label>
          <textarea
            id="main-question-box"
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              mode === "check"
                ? "اكتب محاولتك أو خطوات حلك هنا، أو صوّر دفترك بالأسفل لنحدد لك أين الخطأ ونصححه خطوة بخطوة..."
                : mode === "solve"
                ? "اكتب سؤالك أو المسألة هنا... مثال: إذا كان محيط مربع 36 سم فما طول ضلعه؟"
                : mode === "translate"
                ? "اكتب النص أو المصطلح الدراسي لترجمته وشرح معناه بدقة..."
                : "الصق نص الدرس أو اكتب عنوان الموضوع لتلخيصه خطوة بخطوة..."
            }
            className="w-full p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-800 transition-colors"
          />

          {/* 3 Equal Action Tiles: كاميرا - ملف - صورة */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="min-h-[68px] p-3 rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:border-blue-300 dark:hover:border-blue-600 hover:bg-blue-50/60 dark:hover:bg-blue-950/40 flex flex-col items-center justify-center gap-1.5 text-slate-800 dark:text-slate-200 transition-all cursor-pointer"
            >
              <Camera className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <span className="text-xs sm:text-sm font-bold">كاميرا</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[68px] p-3 rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:border-blue-300 dark:hover:border-blue-600 hover:bg-blue-50/60 dark:hover:bg-blue-950/40 flex flex-col items-center justify-center gap-1.5 text-slate-800 dark:text-slate-200 transition-all cursor-pointer"
            >
              <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <span className="text-xs sm:text-sm font-bold">ملف PDF / نص</span>
            </button>

            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="min-h-[68px] p-3 rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:border-blue-300 dark:hover:border-blue-600 hover:bg-blue-50/60 dark:hover:bg-blue-950/40 flex flex-col items-center justify-center gap-1.5 text-slate-800 dark:text-slate-200 transition-all cursor-pointer"
            >
              <ImageIcon className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <span className="text-xs sm:text-sm font-bold">صورة</span>
            </button>
          </div>

          {/* Info Note */}
          <div className="rounded-xl bg-blue-50/80 dark:bg-slate-800/80 px-4 py-2.5 flex items-center justify-center gap-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>ارفع PDF أو صورة للدرس وسنشرحه لك ونتوقع أسئلة الاختبار تلقائياً</span>
          </div>

          {/* Attached Image / PDF / File Preview */}
          {(attachedImage || attachedDocument || attachedFileText) && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {attachedImage && (
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200">
                  <img
                    src={attachedImage.previewUrl}
                    alt={attachedImage.name}
                    className="w-10 h-10 rounded-lg object-cover"
                  />
                  <span className="max-w-[160px] truncate font-medium">{attachedImage.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachedImage(null)}
                    aria-label="إزالة الصورة"
                    className="p-1 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900 text-blue-700 dark:text-blue-300 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
              {attachedDocument && (
                <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-900 dark:text-rose-200">
                  <FileText className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span className="max-w-[180px] truncate font-bold">{attachedDocument.name}</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-extrabold">
                    PDF
                  </span>
                  <button
                    type="button"
                    onClick={() => setAttachedDocument(null)}
                    aria-label="إزالة ملف PDF"
                    className="p-1 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
              {attachedFileText && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200">
                  <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="max-w-[160px] truncate font-medium">{attachedFileText.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachedFileText(null)}
                    aria-label="إزالة الملف"
                    className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-400 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Voice / Lecture Recorder Drawer */}
          {showRecorder && (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <Mic className="w-4 h-4 text-orange-500" />
                  <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    مسجّل ومفرّغ المحاضرة
                  </span>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {String(Math.floor(recordSeconds / 60)).padStart(2, "0")}:
                  {String(recordSeconds % 60).padStart(2, "0")}
                </span>
              </div>

              <textarea
                rows={3}
                value={lectureNotes}
                onChange={(e) => setLectureNotes(e.target.value)}
                placeholder="ابدأ التسجيل الصوتي ليتم تفريغ كلام المحاضر هنا، أو اكتب ملاحظات المحاضرة..."
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={toggleRecording}
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer ${
                    isRecording
                      ? "bg-red-600 text-white hover:bg-red-700"
                      : "bg-slate-900 dark:bg-slate-700 text-white hover:bg-slate-800"
                  }`}
                >
                  {isRecording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  <span>{isRecording ? "إيقاف التسجيل" : "بدء التسجيل الصوتي"}</span>
                </button>

                <button
                  type="button"
                  onClick={applyLectureToAsk}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  اعتماد وتلخيص المحاضرة
                </button>
              </div>
            </div>
          )}

          {/* Primary Solve / Summarize / Translate CTA directly below the question box */}
          <button
            type="submit"
            disabled={askLoading}
            className="w-full min-h-[54px] rounded-full bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] disabled:opacity-60 text-white font-extrabold text-base sm:text-lg shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2.5 transition-all cursor-pointer"
          >
            {askLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>جاري التحليل...</span>
              </>
            ) : (
              <>
                <span>
                  {mode === "check"
                    ? "صحّح حلي الآن"
                    : mode === "summarize"
                    ? "لخّص الآن"
                    : mode === "translate"
                    ? "ترجم الآن"
                    : "حل الآن"}
                </span>
                <Sparkles className="w-5 h-5" />
                <ArrowLeft className="w-5 h-5" />
              </>
            )}
          </button>
        </form>

        {/* Ask Error Message */}
        {askError && (
          <div
            role="alert"
            className="rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-4 text-sm text-red-800 dark:text-red-300 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          >
            <span>{askError}</span>
            <button
              type="button"
              onClick={() => void handleAskSubmit()}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>إعادة المحاولة</span>
            </button>
          </div>
        )}

        {/* Ask Answer Result */}
        {askResult && (
          <div className="rounded-2xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/80 p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                  {subject} · {answerStyle}
                </p>
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 mt-0.5">
                  {askResult.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={handleSaveAskResult}
                disabled={savedMain}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                  savedMain
                    ? "bg-emerald-600 text-white"
                    : "bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                }`}
              >
                {savedMain ? <Check className="w-4 h-4" /> : <BookmarkPlus className="w-4 h-4" />}
                <span>{savedMain ? "تم الحفظ في مصادرك" : "حفظ في مصادرك"}</span>
              </button>
            </div>

            {/* Export & Smart Chat Action Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => setLessonChatOpen(true)}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>المحادثة الذكية</span>
              </button>

              <button
                type="button"
                onClick={handleExportLessonImages}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 shrink-0" />
                <span>حفظ كـ صورة</span>
              </button>

              <button
                type="button"
                onClick={handleExportLessonPdf}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>حفظ كـ PDF</span>
              </button>

              <button
                type="button"
                onClick={handleShareLesson}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>مشاركة</span>
              </button>
            </div>

            {/* Standout Study Tools Strip: بطاقات مراجعة - خريطة ذهنية - اختبار بالمؤقت - تحدي واتساب */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() =>
                  setStudyToolModal({ type: "flashcards", source: currentLessonSource })
                }
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 text-amber-800 dark:text-amber-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>بطاقات المراجعة</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setStudyToolModal({ type: "mindmap", source: currentLessonSource })
                }
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 hover:bg-violet-100 text-violet-800 dark:text-violet-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Network className="w-3.5 h-3.5 shrink-0" />
                <span>خريطة ذهنية</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setStudyToolModal({ type: "exam", source: currentLessonSource })
                }
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Timer className="w-3.5 h-3.5 shrink-0" />
                <span>اختبار بالمؤقت</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setStudyToolModal({ type: "challenge", source: currentLessonSource })
                }
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 hover:bg-orange-100 text-orange-800 dark:text-orange-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>تحدي واتساب</span>
              </button>
            </div>

            {exportNotice && (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{exportNotice}</span>
              </div>
            )}

            {askResult.extractedText && (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-3.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                <span className="font-bold text-slate-900 dark:text-slate-100">المحتوى المستخرج: </span>
                <span>{askResult.extractedText}</span>
              </div>
            )}

            {/* Clear Step-by-Step Sections */}
            <div className="space-y-3">
              {askResult.steps.map((step, index) => (
                <div
                  key={index}
                  className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1.5"
                >
                  <div className="flex items-center gap-2 text-sm font-bold text-blue-700 dark:text-blue-400">
                    <span className="tabular-nums">{String(index + 1).padStart(2, "0")}.</span>
                    <span>{step.stepTitle}</span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {step.explanation}
                  </p>
                </div>
              ))}
            </div>

            {/* Predicted Exam Questions Section */}
            {askResult.predictedQuestions && askResult.predictedQuestions.length > 0 && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center gap-2 px-1">
                  <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
                    توقع أسئلة الاختبار وإجاباتها
                  </h4>
                </div>
                <div className="space-y-3">
                  {askResult.predictedQuestions.map((pq, qIdx) => (
                    <div
                      key={qIdx}
                      className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-blue-700 dark:text-blue-400">
                          السؤال المتوقع {qIdx + 1} · {pq.questionType}
                        </span>
                      </div>
                      <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-relaxed">
                        {pq.question}
                      </p>
                      {pq.options && pq.options.length > 0 && (
                        <ul className="space-y-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300 pr-2">
                          {pq.options.map((opt, optIdx) => (
                            <li key={optIdx}>
                              {optIdx + 1}) {opt}
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-3 space-y-1">
                        <div className="text-xs sm:text-sm font-extrabold text-emerald-800 dark:text-emerald-300">
                          ✓ الإجابة الصحيحة: {pq.correctAnswer}
                        </div>
                        {pq.explanation && (
                          <p className="text-xs text-emerald-900/80 dark:text-emerald-200/80 leading-relaxed">
                            {pq.explanation}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 p-4 space-y-1">
                <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  الخلاصة / النتيجة النهائية
                </div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 whitespace-pre-line">
                  {askResult.finalAnswer}
                </p>
              </div>
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 p-4 space-y-1">
                <div className="text-xs font-bold text-blue-700 dark:text-blue-400">الفكرة الأساسية</div>
                <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">
                  {askResult.keyIdea}
                </p>
              </div>
            </div>

            {askResult.quickSummary && askResult.quickSummary.length > 0 && (
              <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-4 space-y-2">
                <div className="text-xs sm:text-sm font-extrabold text-amber-800 dark:text-amber-300">
                  ملخص سريع للدرس
                </div>
                <ul className="space-y-1.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200">
                  {askResult.quickSummary.map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Feature #1: مصحّح دفترك (Homework Solution Checker Result) */}
        {checkResult && (
          <div className="rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/80 p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold tabular-nums ${
                      checkResult.overallScore >= 85
                        ? "bg-emerald-600 text-white"
                        : checkResult.overallScore >= 50
                        ? "bg-amber-500 text-white"
                        : "bg-rose-600 text-white"
                    }`}
                  >
                    الدرجة: {checkResult.overallScore}%
                  </span>
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {subject} · مصحّح دفترك
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100">
                  {checkResult.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={handleSaveAskResult}
                disabled={savedMain}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                  savedMain
                    ? "bg-emerald-600 text-white"
                    : "bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                }`}
              >
                {savedMain ? <Check className="w-4 h-4" /> : <BookmarkPlus className="w-4 h-4" />}
                <span>{savedMain ? "تم الحفظ في مصادرك" : "حفظ التصحيح في مصادرك"}</span>
              </button>
            </div>

            {checkResult.extractedProblem && (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 p-3.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                <span className="font-bold text-slate-900 dark:text-slate-100">المسألة المستخرجة: </span>
                <span>{checkResult.extractedProblem}</span>
              </div>
            )}

            <div className="space-y-3">
              {checkResult.stepsFeedback.map((step, idx) => {
                const isOk = step.status === "correct";
                const isMissing = step.status === "missing";
                return (
                  <div
                    key={idx}
                    className={`rounded-2xl bg-white dark:bg-slate-900 border p-4 space-y-2.5 ${
                      isOk
                        ? "border-emerald-200 dark:border-emerald-800"
                        : isMissing
                        ? "border-rose-200 dark:border-rose-800"
                        : "border-amber-200 dark:border-amber-800"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                        {idx + 1}. {step.stepLabel}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 ${
                          isOk
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            : isMissing
                            ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                        }`}
                      >
                        {isOk ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isOk ? "صحيحة" : isMissing ? "خطوة ناقصة" : "تحتاج تعديل"}
                        </span>
                      </span>
                    </div>

                    {step.studentWork && (
                      <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/80 rounded-xl p-2.5">
                        <span className="font-bold text-slate-800 dark:text-slate-100">كتابتك: </span>
                        {step.studentWork}
                      </div>
                    )}

                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                      {step.feedback}
                    </p>

                    {!isOk && step.correction && (
                      <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-2.5 text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200">
                        ✓ التصحيح الصحيح: {step.correction}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {checkResult.summaryTip && (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 p-3.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                <span className="font-extrabold text-blue-700 dark:text-blue-400">نصيحة المعلم: </span>
                {checkResult.summaryTip}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Quick Options: خيارات سريعة */}
      <section className="space-y-3">
        <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 px-1">
          خيارات سريعة
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => {
              setMode("summarize");
              cameraInputRef.current?.click();
            }}
            className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-blue-200/80 dark:border-blue-800/70 hover:border-blue-400 p-4 sm:p-5 text-center space-y-2 transition-all cursor-pointer shadow-xs"
          >
            <span className="w-11 h-11 mx-auto rounded-full bg-blue-500 text-white flex items-center justify-center shadow-sm">
              <Camera className="w-5 h-5" />
            </span>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
              صوّر محاضرتك
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              صوّر السبورة ونلخّصها لك
            </p>
          </button>

          <button
            type="button"
            onClick={() => setShowRecorder((prev) => !prev)}
            className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-orange-200/90 dark:border-orange-800/70 hover:border-orange-400 p-4 sm:p-5 text-center space-y-2 transition-all cursor-pointer shadow-xs"
          >
            <span className="w-11 h-11 mx-auto rounded-full bg-orange-400 text-white flex items-center justify-center shadow-sm">
              <Mic className="w-5 h-5" />
            </span>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
              سجّل محاضرة
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              سجّل صوت الشرح ونحوّله لملخص
            </p>
          </button>
        </div>
      </section>

      {/* Exam Solver Box matching IMG_2927 */}
      <section className="rounded-3xl bg-gradient-to-b from-[#CBEAD7] via-[#E8F6EE] to-white dark:from-emerald-950/60 dark:via-slate-900 dark:to-slate-900 border border-emerald-200/90 dark:border-emerald-800/80 p-5 sm:p-6 space-y-4 shadow-[0_8px_28px_rgba(16,185,129,0.08)] dark:shadow-none">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100">
            ضيف لي هنا صور اختبارك ونحله لك
          </h2>
          <span className="w-10 h-10 rounded-xl bg-white/80 dark:bg-emerald-950/60 text-blue-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-200/70 dark:border-emerald-800">
            <Upload className="w-5 h-5" />
          </span>
        </div>

        <form onSubmit={handleExamSubmit} className="space-y-3">
          <label htmlFor="exam-question-input" className="sr-only">
            اكتب سؤال الاختبار هنا
          </label>
          <input
            id="exam-question-input"
            type="text"
            value={examQuestion}
            onChange={(e) => setExamQuestion(e.target.value)}
            placeholder="اكتب سؤال الاختبار هنا"
            className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#D8E7DC]/80 dark:bg-slate-800 border border-emerald-200/80 dark:border-emerald-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-600 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          {examImages.length > 0 && (
            <div className="flex flex-wrap gap-2.5">
              {examImages.map((img, idx) => (
                <div
                  key={`${img.name}-${idx}`}
                  className="rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 p-1.5 flex items-center gap-2"
                >
                  <img
                    src={img.previewUrl}
                    alt={img.name}
                    className="w-12 h-12 object-cover rounded-lg"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-200 max-w-[100px] truncate">
                    {img.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setExamImages((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="حذف صورة الاختبار"
                    className="p-1 rounded-lg hover:bg-red-50 text-slate-500 hover:text-red-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="submit"
              disabled={examLoading}
              className="min-h-[46px] px-5 py-2.5 rounded-full bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] disabled:opacity-60 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
            >
              {examLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري الحل...</span>
                </>
              ) : (
                <>
                  <span>إرسال</span>
                  <Send className="w-4 h-4 -translate-x-0.5" />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => examInputRef.current?.click()}
              className="min-h-[46px] px-5 py-2.5 rounded-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-800 dark:text-emerald-200 font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>رفع صور الاختبار</span>
              <Upload className="w-4 h-4 text-blue-600 dark:text-emerald-400" />
            </button>
          </div>
        </form>

        {examError && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-3.5 text-sm text-red-800 dark:text-red-300"
          >
            {examError}
          </div>
        )}

        {examResult && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {examResult.examTitle}
              </h3>
              <button
                type="button"
                onClick={handleSaveExamResult}
                disabled={savedExam}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                  savedExam
                    ? "bg-emerald-600 text-white"
                    : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 border border-emerald-200"
                }`}
              >
                {savedExam ? <Check className="w-4 h-4" /> : <BookmarkPlus className="w-4 h-4" />}
                <span>{savedExam ? "تم الحفظ في مصادرك" : "حفظ حل الاختبار"}</span>
              </button>
            </div>

            {examResult.extractedQuestions && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 p-3 rounded-xl">
                {examResult.extractedQuestions}
              </p>
            )}

            <div className="space-y-3">
              {examResult.solutions.map((item, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-800/60 space-y-1.5"
                >
                  <div className="text-sm font-bold text-emerald-900 dark:text-emerald-300">
                    {item.questionLabel}
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {item.steps}
                  </p>
                  <div className="text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-400 pt-1">
                    الإجابة الصحيحة: {item.correctAnswer}
                  </div>
                </div>
              ))}
            </div>

            <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 p-3 rounded-xl">
              <span className="font-bold text-emerald-800 dark:text-emerald-400">نصيحة مهمة: </span>
              {examResult.examTip}
            </div>
          </div>
        )}
      </section>

      {/* Discover More: 3 Vibrant Pastel Gradient Cards matching Screenshot 2 */}
      <section className="space-y-3">
        <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 px-1">
          اكتشف أكثر
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <button
            type="button"
            onClick={() => setLessonChatOpen(true)}
            className="rounded-3xl bg-gradient-to-b from-blue-100 via-blue-100/90 to-blue-200/80 dark:from-blue-950/80 dark:to-blue-900/60 border border-blue-200/70 dark:border-blue-800/70 p-5 text-center space-y-2.5 hover:scale-[1.01] transition-transform cursor-pointer"
          >
            <span className="w-12 h-12 mx-auto rounded-full bg-blue-600 text-white flex items-center justify-center shadow-sm">
              <Bot className="w-6 h-6" />
            </span>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              المحادثة الذكية للدرس
            </h3>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              ناقش درسك بذكاء، حل الواجب خطوة بخطوة، ارسم ملصق أو ابحث بالويب
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setStudyToolModal({ type: "challenge", source: currentLessonSource })
            }
            className="rounded-3xl bg-gradient-to-b from-orange-100 via-orange-100/90 to-amber-200/80 dark:from-orange-950/70 dark:to-amber-900/50 border border-orange-200/70 dark:border-orange-800/70 p-5 text-center space-y-2.5 hover:scale-[1.01] transition-transform cursor-pointer"
          >
            <span className="w-12 h-12 mx-auto rounded-full bg-orange-500 text-white flex items-center justify-center shadow-sm">
              <Trophy className="w-6 h-6" />
            </span>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              تحدي الأصدقاء (واتساب)
            </h3>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              أنشئ رابط تحدٍ من 5 أسئلة وشاركه مع ربعك
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setStudyToolModal({ type: "exam", source: currentLessonSource })
            }
            className="rounded-3xl bg-gradient-to-b from-purple-100 via-purple-100/90 to-violet-200/80 dark:from-purple-950/70 dark:to-violet-900/50 border border-purple-200/70 dark:border-purple-800/70 p-5 text-center space-y-2.5 hover:scale-[1.01] transition-transform cursor-pointer"
          >
            <span className="w-12 h-12 mx-auto rounded-full bg-purple-600 text-white flex items-center justify-center shadow-sm">
              <ClipboardCheck className="w-6 h-6" />
            </span>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              محاكي الاختبار بالمؤقت
            </h3>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              اختبر نفسك بمؤقت حقيقي واكتشف نقاط ضعفك
            </p>
          </button>
        </div>
      </section>

      {/* Bottom Sample + Solve Now Pill CTA matching Screenshot 2 */}
      <section className="space-y-3 pt-1">
        <button
          type="button"
          onClick={() => {
            setMode("solve");
            setSubject("الرياضيات");
            setQuestion("إذا كان محيط مربع ٣٦ سم فما طول ضلعه؟");
          }}
          className="w-full rounded-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-blue-300 px-4 py-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 text-center cursor-pointer transition-colors"
        >
          مثال: إذا كان محيط مربع ٣٦ سم فما طول ضلعه؟
        </button>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setMode("solve");
              setSubject("الرياضيات");
              setQuestion("حل المعادلة التالية خطوة بخطوة: 3x + 7 = 22");
            }}
            className="min-h-[42px] px-4 py-2 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-300 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>حل المعادلات</span>
          </button>

          <button
            type="button"
            onClick={handleClearContent}
            className="min-h-[42px] px-4 py-2 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-red-300 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Clock className="w-4 h-4 text-slate-500" />
            <span>حذف المحتوى</span>
          </button>
        </div>

        <div className="rounded-full bg-white/90 dark:bg-slate-900/90 border border-blue-100 dark:border-slate-800 py-2.5 px-4 flex items-center justify-center gap-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300">
          <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>نضمن لك نتائج دقيقة ومعلومات موثوقة</span>
        </div>
      </section>

      {/* ChatGPT-Style Smart Lesson Chat Modal */}
      <LessonChatModal
        isOpen={lessonChatOpen}
        onClose={() => setLessonChatOpen(false)}
        subject={subject}
        lessonTitle={askResult?.title}
        lessonContext={lessonContextForChat}
        currentUid={currentUid}
        adminToken={adminToken}
        initialImage={attachedImage}
        initialDocument={attachedDocument}
        onSaveToSources={onSaveToSources}
        onRewardXp={onRewardXp}
      />

      {/* Standout Study Modals: Flashcards, Mind Map, Timed Exam, Friend Challenge */}
      <FlashcardsModal
        isOpen={studyToolModal?.type === "flashcards"}
        onClose={() => setStudyToolModal(null)}
        source={studyToolModal?.source || null}
        adminToken={adminToken}
        onRewardXp={onRewardXp}
      />
      <MindMapModal
        isOpen={studyToolModal?.type === "mindmap"}
        onClose={() => setStudyToolModal(null)}
        source={studyToolModal?.source || null}
        adminToken={adminToken}
      />
      <TimedExamModal
        isOpen={studyToolModal?.type === "exam"}
        onClose={() => setStudyToolModal(null)}
        source={studyToolModal?.source || null}
        adminToken={adminToken}
        onRewardXp={onRewardXp}
      />
      <FriendChallengeModal
        isOpen={studyToolModal?.type === "challenge"}
        onClose={() => setStudyToolModal(null)}
        source={studyToolModal?.source || null}
        currentUid={currentUid}
        playerName={playerName}
        adminToken={adminToken}
        onRewardXp={onRewardXp}
      />
    </div>
  );
}
