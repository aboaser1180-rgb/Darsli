import {
  Bot,
  Check,
  Code2,
  Download,
  Edit3,
  FileText,
  Filter,
  FolderCheck,
  Image as ImageIcon,
  Layers,
  List,
  ListOrdered,
  MessageSquare,
  Network,
  Palette,
  RotateCcw,
  Save,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  Type,
  Upload,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  FileBackgroundConfig,
  FileBackgroundPreset,
  FileCategory,
  FileCustomization,
  FontOption,
  PageId,
  PageStyleOption,
  SavedFile,
} from "../types";
import {
  compressBackgroundImageFile,
  DEFAULT_FILE_BACKGROUND,
  getFileBackgroundConfig,
  saveFileBackgroundConfig,
} from "../utils/fileBackgroundStorage";
import {
  buildSavedFileCanvases,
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

interface SourcesPageProps {
  files: SavedFile[];
  initialSelectedFileId?: string | null;
  onClearInitialSelectedFile?: () => void;
  currentUid?: string;
  isAuthenticated?: boolean;
  playerName?: string;
  adminToken?: string | null;
  onSaveToSources?: (params: {
    title: string;
    subject: string;
    category: FileCategory;
    content: string;
  }) => void;
  onRewardXp: (points: number, countAsSolved?: boolean) => void;
  onUpdateFile: (updated: SavedFile) => void;
  onDeleteFile: (id: string) => void;
  onNavigate: (page: PageId) => void;
}

const HEADING_COLORS = [
  { label: "أزرق تقريري", value: "#0F5472" },
  { label: "أزرق كلاسيكي", value: "#2563EB" },
  { label: "أخضر داكن", value: "#059669" },
  { label: "بنفسجي هادئ", value: "#6D28D9" },
  { label: "برتقالي دافئ", value: "#EA580C" },
];

const BACKGROUND_PRESETS: Array<{
  id: FileBackgroundPreset;
  label: string;
  swatch: string;
}> = [
  { id: "white", label: "أبيض نقي", swatch: "#FFFFFF" },
  { id: "ice", label: "سماوي هادئ", swatch: "#EEF6FC" },
  { id: "warm", label: "ورق كريمي", swatch: "#FCF8EF" },
  { id: "mint", label: "أخضر ناعم", swatch: "#F0FBF6" },
  { id: "lavender", label: "بنفسجي ناعم", swatch: "#F6F3FF" },
  { id: "dots", label: "نقاط هادئة", swatch: "#F8FAFC" },
  { id: "gradient", label: "تدرج ناعم", swatch: "linear-gradient(135deg,#F2F8FF,#FFFFFF)" },
];

const FONT_OPTIONS: Array<{ value: FontOption; label: string; className: string }> = [
  { value: "ibm", label: "IBM Plex Arabic", className: "font-ibm" },
  { value: "cairo", label: "Cairo العريض", className: "font-cairo" },
  { value: "tajawal", label: "Tajawal العصري", className: "font-tajawal" },
  { value: "amiri", label: "Amiri الأكاديمي", className: "font-amiri" },
  { value: "code", label: "JetBrains Mono", className: "font-code" },
];

const PAGE_STYLE_OPTIONS: Array<{ value: PageStyleOption; label: string }> = [
  { value: "plain", label: "صفحة نظيفة" },
  { value: "lined", label: "صفحة مسطرة" },
  { value: "grid", label: "ورقة شبكة" },
  { value: "academic", label: "إطار أكاديمي" },
];

export function SourcesPage({
  files,
  initialSelectedFileId = null,
  onClearInitialSelectedFile,
  currentUid,
  isAuthenticated = false,
  playerName = "زائر",
  adminToken = null,
  onSaveToSources,
  onRewardXp,
  onUpdateFile,
  onDeleteFile,
  onNavigate,
}: SourcesPageProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"recent" | "name" | "size">("recent");
  const [filterCategory, setFilterCategory] = useState<"الكل" | FileCategory>("الكل");
  const [showSearchInput, setShowSearchInput] = useState(false);

  const [selectedFileId, setSelectedFileId] = useState<string>(
    initialSelectedFileId || files[0]?.id || ""
  );
  const [draftContent, setDraftContent] = useState<string>("");
  const [draftCustom, setDraftCustom] = useState<FileCustomization | null>(null);
  const [draftBg, setDraftBg] = useState<FileBackgroundConfig>({ ...DEFAULT_FILE_BACKGROUND });
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const [expandedRow, setExpandedRow] = useState<null | "content" | "note" | "font" | "page">(
    null
  );
  const [showPreview, setShowPreview] = useState(true);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [activeToolModal, setActiveToolModal] = useState<
    null | {
      type: "flashcards" | "mindmap" | "exam" | "challenge" | "chat";
      source: StudySourceInput;
    }
  >(null);

  useEffect(() => {
    if (initialSelectedFileId) {
      setSelectedFileId(initialSelectedFileId);
      setShowPreview(true);
      onClearInitialSelectedFile?.();
    }
  }, [initialSelectedFileId, onClearInitialSelectedFile]);

  const selectedFile = useMemo(
    () => files.find((f) => f.id === selectedFileId) || files[0] || null,
    [files, selectedFileId]
  );

  useEffect(() => {
    if (selectedFile) {
      setSelectedFileId(selectedFile.id);
      setDraftContent(selectedFile.content);
      setDraftCustom({ ...selectedFile.customization });
      setDraftBg(getFileBackgroundConfig(selectedFile.id, currentUid));
    } else {
      setDraftContent("");
      setDraftCustom(null);
      setDraftBg({ ...DEFAULT_FILE_BACKGROUND });
    }
  }, [selectedFile?.id, currentUid]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = files.filter((f) => {
      const matchesQuery =
        !q ||
        f.title.toLowerCase().includes(q) ||
        f.subject.toLowerCase().includes(q) ||
        f.content.toLowerCase().includes(q);
      const matchesCat = filterCategory === "الكل" || f.category === filterCategory;
      return matchesQuery && matchesCat;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.title.localeCompare(b.title, "ar");
      if (sortBy === "size") return b.sizeKb - a.sizeKb;
      return b.editCount - a.editCount;
    });
  }, [files, searchQuery, sortBy, filterCategory]);

  const cycleSort = () => {
    setSortBy((prev) =>
      prev === "recent" ? "name" : prev === "name" ? "size" : "recent"
    );
  };

  const cycleFilter = () => {
    const order: Array<"الكل" | FileCategory> = ["الكل", "واجب", "ملخص", "اختبار"];
    const nextIdx = (order.indexOf(filterCategory) + 1) % order.length;
    setFilterCategory(order[nextIdx]);
  };

  const handleSelectForEdit = (file: SavedFile, openContentEditor = false) => {
    setSelectedFileId(file.id);
    setDraftContent(file.content);
    setDraftCustom({ ...file.customization });
    setDraftBg(getFileBackgroundConfig(file.id, currentUid));
    if (openContentEditor) {
      setExpandedRow("content");
      setShowPreview(true);
    }
    const editorEl = document.getElementById("file-customizer-box");
    editorEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const handleCancelChanges = () => {
    if (!selectedFile) return;
    setDraftContent(selectedFile.content);
    setDraftCustom({ ...selectedFile.customization });
    setDraftBg(getFileBackgroundConfig(selectedFile.id, currentUid));
    setExpandedRow(null);
    setSaveToast("تم إلغاء التعديلات");
    setTimeout(() => setSaveToast(null), 2200);
  };

  const updateDraftBg = (nextBg: FileBackgroundConfig) => {
    setDraftBg(nextBg);
    if (selectedFile) {
      saveFileBackgroundConfig(selectedFile.id, nextBg, currentUid);
    }
  };

  const handleBgImagePick = async (filesList: FileList | null) => {
    if (!filesList || filesList.length === 0) return;
    const file = filesList[0];
    if (!file.type.startsWith("image/")) {
      showToastMsg("يرجى اختيار صورة صالحة للخلفية");
      return;
    }
    try {
      const compressedDataUrl = await compressBackgroundImageFile(file);
      updateDraftBg({
        ...draftBg,
        preset: "custom_image",
        imageDataUrl: compressedDataUrl,
      });
      setShowPreview(true);
      showToastMsg("تمت إضافة خلفية الصورة للملف");
    } catch {
      showToastMsg("تعذر قراءة صورة الخلفية");
    }
  };

  const handleSaveChanges = () => {
    if (!selectedFile || !draftCustom) return;
    saveFileBackgroundConfig(selectedFile.id, draftBg, currentUid);
    const computedKb = Math.max(
      8,
      Math.round((new Blob([draftContent + draftCustom.note]).size / 1024) * 10 + 18)
    );
    const updated: SavedFile = {
      ...selectedFile,
      content: draftContent,
      customization: draftCustom,
      editCount: selectedFile.editCount + 1,
      sizeKb: computedKb,
      status: "تم الحفظ",
      updatedAt: "الآن",
    };
    onUpdateFile(updated);
    setSaveToast("تم حفظ التغييرات والخلفية");
    setTimeout(() => setSaveToast(null), 2500);
  };

  const showToastMsg = (msg: string) => {
    setSaveToast(msg);
    setTimeout(() => setSaveToast(null), 2600);
  };

  const resolveFileSnapshot = (
    target?: SavedFile
  ): { file: SavedFile; bg: FileBackgroundConfig } | null => {
    const file = target || selectedFile;
    if (!file) return null;
    if (selectedFile && file.id === selectedFile.id && draftCustom) {
      return {
        file: {
          ...file,
          content: draftContent,
          customization: draftCustom,
        },
        bg: draftBg,
      };
    }
    return {
      file,
      bg: getFileBackgroundConfig(file.id, currentUid),
    };
  };

  const handleExportPng = async (target?: SavedFile) => {
    const snap = resolveFileSnapshot(target);
    if (!snap) return;
    const canvases = await buildSavedFileCanvases(snap.file, snap.bg);
    if (exportCanvasesAsImages(canvases, snap.file.title)) {
      showToastMsg(
        canvases.length > 1
          ? `تم حفظ الملف كـ ${canvases.length} صور عالية الجودة`
          : "تم حفظ الملف كصورة عالية الجودة"
      );
    }
  };

  const handleExportPdf = async (target?: SavedFile) => {
    const snap = resolveFileSnapshot(target);
    if (!snap) return;
    const canvases = await buildSavedFileCanvases(snap.file, snap.bg);
    if (exportCanvasesAsPdf(canvases, snap.file.title)) {
      showToastMsg(`تم تحويل "${snap.file.title}" إلى ملف PDF مرتب`);
    }
  };

  const handleShareFile = async (target?: SavedFile) => {
    const snap = resolveFileSnapshot(target);
    if (!snap) return;
    const canvases = await buildSavedFileCanvases(snap.file, snap.bg);
    const outcome = await shareCanvasesOrText({
      canvases,
      title: snap.file.title,
      textSummary: `${snap.file.title} (${snap.file.subject})\n\n${snap.file.content}`,
      asPdf: true,
      filenameBase: snap.file.title,
    });
    if (outcome === "shared") showToastMsg("تمت مشاركة الملف بنجاح");
    else if (outcome === "copied") showToastMsg("تم نسخ محتوى الملف للمشاركة");
    else showToastMsg("تم تجهيز وتحميل ملف PDF للمشاركة");
  };

  const fontClass =
    FONT_OPTIONS.find((f) => f.value === draftCustom?.fontFamily)?.className || "font-ibm";

  const getPageSurfaceClasses = (style: PageStyleOption | undefined) => {
    if (style === "lined") {
      return "bg-[repeating-linear-gradient(transparent,transparent_27px,rgba(148,163,184,0.22)_28px)]";
    }
    if (style === "grid") {
      return "bg-[linear-gradient(to_right,rgba(148,163,184,0.14)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.14)_1px,transparent_1px)] bg-[size:22px_22px]";
    }
    if (style === "academic") {
      return "ring-2 ring-inset ring-slate-300 dark:ring-slate-700";
    }
    return "";
  };

  const getBackgroundStyleObject = (bg: FileBackgroundConfig): Record<string, string> => {
    if (bg.preset === "ice") return { backgroundColor: "#F4F9FD" };
    if (bg.preset === "warm") return { backgroundColor: "#FCF8EF" };
    if (bg.preset === "mint") return { backgroundColor: "#F3FBF7" };
    if (bg.preset === "lavender") return { backgroundColor: "#F7F5FF" };
    if (bg.preset === "gradient") {
      return { backgroundImage: "linear-gradient(135deg, #F3F8FF 0%, #FFFFFF 55%, #EDF5FC 100%)" };
    }
    if (bg.preset === "dots") {
      return {
        backgroundColor: "#FFFFFF",
        backgroundImage: "radial-gradient(rgba(15,84,114,0.14) 1.2px, transparent 1.2px)",
        backgroundSize: "18px 18px",
      };
    }
    if (bg.preset === "custom_color") return { backgroundColor: bg.customColor || "#F4F9FD" };
    return { backgroundColor: "#FFFFFF" };
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5 sm:space-y-6">
      {/* Header matching Screenshot 3 */}
      <div className="flex items-center justify-between gap-4 pt-1">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100">
            الملفات المحفوظة
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
            إدارة ملفاتك وحفظها بسهولة
          </p>
        </div>

        <span className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#3B82F6] to-[#1D4ED8] text-white flex items-center justify-center shadow-lg shadow-blue-500/25 shrink-0">
          <Code2 className="w-7 h-7" />
        </span>
      </div>

      {/* Device/Account Privacy Guarantee Banner */}
      <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/70 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-emerald-900 dark:text-emerald-200">
        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span>
          {isAuthenticated
            ? "ملفاتك محفوظة بشكل خاص في حسابك ولا يراها أي مستخدم آخر."
            : "ملفاتك خاصة بك ومحفوظة على جهازك فقط، ولن تظهر لأي زائر آخر."}
        </span>
      </div>

      {/* 6-Action Toolbar Card: بحث سريع - ترتيب - فلترة - حفظ كصورة - تحويل PDF - مشاركة الملف */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-blue-100/90 dark:border-slate-800 shadow-[0_6px_22px_rgba(37,99,235,0.06)] dark:shadow-none grid grid-cols-3 sm:grid-cols-6 divide-x divide-y sm:divide-y-0 divide-x-reverse divide-slate-100 dark:divide-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowSearchInput((s) => !s)}
          className={`min-h-[68px] py-3 px-2 flex flex-col items-center justify-center gap-1.5 text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
            showSearchInput
              ? "bg-blue-50/70 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
              : "text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          }`}
        >
          <Search className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          <span>بحث سريع</span>
        </button>

        <button
          type="button"
          onClick={cycleSort}
          className="min-h-[68px] py-3 px-2 flex flex-col items-center justify-center gap-1.5 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <ListOrdered className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          <span>ترتيب</span>
        </button>

        <button
          type="button"
          onClick={cycleFilter}
          className="min-h-[68px] py-3 px-2 flex flex-col items-center justify-center gap-1.5 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <Filter className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          <span>
            {filterCategory === "الكل" ? "فلترة" : filterCategory}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleExportPng()}
          disabled={!selectedFile}
          className="min-h-[68px] py-3 px-2 flex flex-col items-center justify-center gap-1.5 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <FolderCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          <span>حفظ كصورة</span>
        </button>

        <button
          type="button"
          onClick={() => handleExportPdf()}
          disabled={!selectedFile}
          className="min-h-[68px] py-3 px-2 flex flex-col items-center justify-center gap-1.5 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Download className="w-5 h-5 text-rose-600 dark:text-rose-400" />
          <span>تحويل PDF</span>
        </button>

        <button
          type="button"
          onClick={() => handleShareFile()}
          disabled={!selectedFile}
          className="min-h-[68px] py-3 px-2 flex flex-col items-center justify-center gap-1.5 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Share2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          <span>مشاركة الملف</span>
        </button>
      </div>

      {saveToast && (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-xs sm:text-sm font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{saveToast}</span>
        </div>
      )}

      {showSearchInput && (
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث باسم الملف أو المادة أو الكود..."
            className="w-full min-h-[44px] pr-11 pl-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      )}

      {/* Saved Files Cards */}
      <section className="space-y-3.5">
        {filteredFiles.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-8 text-center space-y-3">
            <span className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <FileText className="w-7 h-7" />
            </span>
            <p className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
              {files.length === 0
                ? "مكتبة ملفاتك فارغة حالياً"
                : "لا توجد ملفات مطابقة للبحث"}
            </p>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              {files.length === 0
                ? "اسأل سؤالاً أو ارفع ملف واجب أو درس ليتم حله وتلخيصه، ثم احفظه هنا في مساحتك الخاصة على جهازك."
                : "جرّب البحث بكلمة أخرى أو إعادة ضبط الفلتر لعرض ملفاتك."}
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() =>
                  files.length === 0
                    ? onNavigate("ask")
                    : (setSearchQuery(""), setFilterCategory("الكل"))
                }
                className="min-h-[42px] px-5 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold cursor-pointer"
              >
                {files.length === 0 ? "اكتب سؤالاً أو ارفع ملفاً" : "عرض كل ملفاتي"}
              </button>
            </div>
          </div>
        ) : (
          filteredFiles.map((file) => {
            const isSelected = selectedFile?.id === file.id;
            const isCpp = file.title.toLowerCase().includes("c++");

            return (
              <article
                key={file.id}
                className={`rounded-3xl bg-white dark:bg-slate-900 border p-5 shadow-[0_8px_28px_rgba(37,99,235,0.06)] dark:shadow-none space-y-4 transition-all ${
                  isSelected
                    ? "border-blue-400 dark:border-blue-600"
                    : "border-blue-100/90 dark:border-slate-800"
                }`}
              >
                <div className="flex items-center justify-between gap-4">
                  {/* Hexagonal C++ / File Badge */}
                  <div className="w-16 h-16 rounded-full bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center shrink-0">
                    {isCpp ? (
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#3B82F6] to-[#1D4ED8] text-white flex items-center justify-center font-extrabold text-sm shadow-sm">
                        C++
                      </div>
                    ) : (
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#60A5FA] to-[#2563EB] text-white flex items-center justify-center shadow-sm">
                        <FileText className="w-6 h-6" />
                      </div>
                    )}
                  </div>

                  {/* File Title & Clean Unboxed Metadata */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <h2
                      dir="auto"
                      className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 truncate"
                    >
                      {file.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{file.status}</span>
                      <span aria-hidden="true">·</span>
                      <span>{file.editCount} التعديل</span>
                      <span aria-hidden="true">·</span>
                      <span>{file.sizeKb} KB</span>
                      <span aria-hidden="true">·</span>
                      <span>{isCpp ? ".cpp" : file.subject}</span>
                    </div>
                  </div>
                </div>

                {/* File Buttons: حذف - تعديل - تخصيص وتصدير + تحويل PDF - مشاركة الملف - حفظ كصورة */}
                <div className="space-y-2.5 pt-1">
                  <div className="grid grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => onDeleteFile(file.id)}
                      className="min-h-[44px] px-3 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 hover:border-red-200 text-slate-700 dark:text-slate-200 hover:text-red-600 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>حذف</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectForEdit(file, true)}
                      className="min-h-[44px] px-3 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Edit3 className="w-4 h-4" />
                      <span>تعديل</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectForEdit(file, false)}
                      className="min-h-[44px] px-3 py-2 rounded-2xl bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>تخصيص وتصدير</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleExportPdf(file)}
                      className="min-h-[40px] px-3 py-1.5 rounded-2xl border border-rose-200 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>تحويل PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleExportPng(file)}
                      className="min-h-[40px] px-3 py-1.5 rounded-2xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>حفظ كصورة</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleShareFile(file)}
                      className="min-h-[40px] px-3 py-1.5 rounded-2xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100 dark:hover:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>مشاركة الملف</span>
                    </button>
                  </div>

                  {/* Smart Revision Tools Row per File */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveToolModal({
                          type: "chat",
                          source: {
                            title: file.title,
                            subject: file.subject,
                            content: file.content,
                          },
                        })
                      }
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/80 dark:bg-blue-950/40 hover:bg-blue-100 text-blue-800 dark:text-blue-300 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Bot className="w-3.5 h-3.5 shrink-0" />
                      <span>محادثة ذكية</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setActiveToolModal({
                          type: "flashcards",
                          source: {
                            title: file.title,
                            subject: file.subject,
                            content: file.content,
                          },
                        })
                      }
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100 text-amber-800 dark:text-amber-300 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5 shrink-0" />
                      <span>بطاقات مراجعة</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setActiveToolModal({
                          type: "mindmap",
                          source: {
                            title: file.title,
                            subject: file.subject,
                            content: file.content,
                          },
                        })
                      }
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-violet-200 dark:border-violet-800/70 bg-violet-50/70 dark:bg-violet-950/30 hover:bg-violet-100 text-violet-800 dark:text-violet-300 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Network className="w-3.5 h-3.5 shrink-0" />
                      <span>خريطة ذهنية</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setActiveToolModal({
                          type: "exam",
                          source: {
                            title: file.title,
                            subject: file.subject,
                            content: file.content,
                          },
                        })
                      }
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-300 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Timer className="w-3.5 h-3.5 shrink-0" />
                      <span>اختبار بالمؤقت</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setActiveToolModal({
                          type: "challenge",
                          source: {
                            title: file.title,
                            subject: file.subject,
                            content: file.content,
                          },
                        })
                      }
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-orange-200 dark:border-orange-800/70 bg-orange-50/70 dark:bg-orange-950/30 hover:bg-orange-100 text-orange-800 dark:text-orange-300 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer col-span-2 sm:col-span-1"
                    >
                      <Users className="w-3.5 h-3.5 shrink-0" />
                      <span>تحدي واتساب</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* File Customization Sheet Card (بوكس تخصيص الملف) matching Screenshot 3 */}
      {selectedFile && draftCustom && (
        <section
          id="file-customizer-box"
          className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-100/90 dark:border-slate-800 shadow-[0_10px_32px_rgba(37,99,235,0.07)] dark:shadow-none overflow-hidden"
        >
          {/* Grab Handle + Header */}
          <div className="pt-3 pb-3 px-5 border-b border-slate-100 dark:border-slate-800 space-y-2">
            <div className="w-12 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 mx-auto" />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Settings className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  تخصيص الملف
                </h2>
              </div>

              <div className="flex items-center gap-3">
                {saveToast && (
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                    <Check className="w-4 h-4" />
                    <span>{saveToast}</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowPreview((p) => !p)}
                  className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {showPreview ? "إخفاء المعاينة" : "معاينة الصفحة"}
                </button>
              </div>
            </div>
          </div>

          {/* Interactive Rows List */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800 px-5">
            {/* Row 1: تعديل نص الحل */}
            <div className="py-3.5 space-y-3">
              <button
                type="button"
                onClick={() =>
                  setExpandedRow(expandedRow === "content" ? null : "content")
                }
                className="w-full flex items-center justify-between gap-3 text-right cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <Edit3 className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                      تعديل نص الحل
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      تحرير محتوى البرنامج أو الشرح
                    </div>
                  </div>
                </div>
                <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {expandedRow === "content" ? "إغلاق" : "تحرير"}
                </span>
              </button>

              {expandedRow === "content" && (
                <textarea
                  rows={6}
                  dir="auto"
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  className="w-full p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 font-code focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              )}
            </div>

            {/* Row 2: إضافة ملاحظة */}
            <div className="py-3.5 space-y-3">
              <button
                type="button"
                onClick={() => setExpandedRow(expandedRow === "note" ? null : "note")}
                className="w-full flex items-center justify-between gap-3 text-right cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <MessageSquare className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                      إضافة ملاحظة
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[240px] sm:max-w-md">
                      {draftCustom.note || "إضافة ملاحظة أو تعليق للملف"}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {expandedRow === "note" ? "تم" : "تعديل"}
                </span>
              </button>

              {expandedRow === "note" && (
                <input
                  type="text"
                  value={draftCustom.note}
                  onChange={(e) =>
                    setDraftCustom({ ...draftCustom, note: e.target.value })
                  }
                  placeholder="اكتب ملاحظة للطالب..."
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              )}
            </div>

            {/* Row 3: تغيير الخط */}
            <div className="py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Type className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                    تغيير الخط
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    اختر نوع الخط للملف
                  </div>
                </div>
              </div>
              <select
                aria-label="تغيير الخط"
                value={draftCustom.fontFamily}
                onChange={(e) =>
                  setDraftCustom({
                    ...draftCustom,
                    fontFamily: e.target.value as FontOption,
                  })
                }
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100"
              >
                {FONT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 4: لون الترويسة والعناوين */}
            <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Palette className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                    لون الترويسة والعناوين
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    {HEADING_COLORS.map((c) => {
                      const active = draftCustom.headingColor === c.value;
                      return (
                        <button
                          key={c.value}
                          type="button"
                          onClick={() =>
                            setDraftCustom({ ...draftCustom, headingColor: c.value })
                          }
                          aria-label={c.label}
                          title={c.label}
                          style={{ backgroundColor: c.value }}
                          className={`w-6 h-6 rounded-full transition-transform cursor-pointer ${
                            active
                              ? "ring-2 ring-offset-2 ring-blue-500 dark:ring-offset-slate-900 scale-115"
                              : "hover:scale-110"
                          }`}
                        />
                      );
                    })}
                    <label
                      title="اختيار لون مخصص"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                    >
                      <input
                        type="color"
                        aria-label="اختيار لون مخصص للعنوان"
                        value={draftCustom.headingColor}
                        onChange={(e) =>
                          setDraftCustom({ ...draftCustom, headingColor: e.target.value })
                        }
                        className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
                      />
                      <span>مخصص</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            {/* Row 4B: خلفية الملف (لون، نمط، أو صورة مخصصة) */}
            <div className="py-4 space-y-3">
              <input
                ref={bgFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleBgImagePick(e.target.files)}
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <ImageIcon className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                      خلفية الملف
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      اختر لون خلفية هادئ أو ارفع صورة خلفية للملف
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => bgFileInputRef.current?.click()}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 border border-blue-200 dark:border-blue-800 text-xs font-bold text-blue-700 dark:text-blue-300 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>رفع صورة خلفية</span>
                  </button>
                  {draftBg.preset === "custom_image" && draftBg.imageDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        updateDraftBg({
                          ...draftBg,
                          preset: "white",
                          imageDataUrl: undefined,
                        })
                      }
                      className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-red-200 dark:border-red-800/70 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 cursor-pointer"
                    >
                      إزالة الصورة
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pr-1">
                {BACKGROUND_PRESETS.map((bgOpt) => {
                  const active = draftBg.preset === bgOpt.id;
                  return (
                    <button
                      key={bgOpt.id}
                      type="button"
                      onClick={() => updateDraftBg({ ...draftBg, preset: bgOpt.id })}
                      className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                        active
                          ? "border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 ring-1 ring-blue-500"
                          : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full border border-slate-300 shrink-0"
                        style={{ background: bgOpt.swatch }}
                      />
                      <span>{bgOpt.label}</span>
                    </button>
                  );
                })}

                <label
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    draftBg.preset === "custom_color"
                      ? "border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                      : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                  }`}
                >
                  <input
                    type="color"
                    aria-label="لون خلفية مخصص"
                    value={draftBg.customColor}
                    onChange={(e) =>
                      updateDraftBg({
                        ...draftBg,
                        preset: "custom_color",
                        customColor: e.target.value,
                      })
                    }
                    className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
                  />
                  <span>لون مخصص</span>
                </label>
              </div>

              {draftBg.preset === "custom_image" && draftBg.imageDataUrl && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={draftBg.imageDataUrl}
                      alt="معاينة الخلفية"
                      className="w-10 h-10 rounded-lg object-cover border border-slate-300"
                    />
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      وضوح صورة الخلفية ({Math.round(draftBg.imageOpacity * 100)}%)
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="شفافية صورة الخلفية"
                    min={8}
                    max={45}
                    value={Math.round(draftBg.imageOpacity * 100)}
                    onChange={(e) =>
                      updateDraftBg({
                        ...draftBg,
                        imageOpacity: Number(e.target.value) / 100,
                      })
                    }
                    className="w-40 accent-blue-600 cursor-pointer"
                  />
                </div>
              )}
            </div>

            {/* Row 5: حجم الخط */}
            <div className="py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 shrink-0">
                <span className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-sm shrink-0">
                  Aa
                </span>
                <div>
                  <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                    حجم الخط
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {draftCustom.fontSize}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 flex-1 max-w-[220px]">
                <input
                  aria-label="حجم الخط"
                  type="range"
                  min={12}
                  max={22}
                  value={draftCustom.fontSize}
                  onChange={(e) =>
                    setDraftCustom({ ...draftCustom, fontSize: Number(e.target.value) })
                  }
                  className="w-full accent-blue-600 cursor-pointer"
                />
                <span className="text-sm font-bold text-slate-700 dark:text-slate-300">Aa</span>
              </div>
            </div>

            {/* Row 6: شريط الغلاف */}
            <div className="py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <ImageIcon className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                    شريط الترويسة الملون
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    إظهار العنوان داخل شريط ملون في أعلى الصفحة
                  </div>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={draftCustom.hasCover}
                onClick={() =>
                  setDraftCustom({ ...draftCustom, hasCover: !draftCustom.hasCover })
                }
                className={`w-12 h-7 rounded-full transition-colors p-1 cursor-pointer flex items-center ${
                  draftCustom.hasCover
                    ? "bg-blue-600 justify-start"
                    : "bg-slate-200 dark:bg-slate-700 justify-end"
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </button>
            </div>

            {/* Row 7: تغيير شكل الصفحة */}
            <div className="py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                    شكل الصفحة والهوامش
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    ورق مسطّر، شبكة، أو إطار أكاديمي
                  </div>
                </div>
              </div>

              <select
                aria-label="تغيير شكل الصفحة"
                value={draftCustom.pageStyle}
                onChange={(e) =>
                  setDraftCustom({
                    ...draftCustom,
                    pageStyle: e.target.value as PageStyleOption,
                  })
                }
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100"
              >
                {PAGE_STYLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 8: ترقيم الأسطر */}
            <div className="py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <List className="w-4 h-4" />
                </span>
                <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  ترقيم الأسطر
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={draftCustom.lineNumbers}
                onClick={() =>
                  setDraftCustom({
                    ...draftCustom,
                    lineNumbers: !draftCustom.lineNumbers,
                  })
                }
                className={`w-12 h-7 rounded-full transition-colors p-1 cursor-pointer flex items-center ${
                  draftCustom.lineNumbers
                    ? "bg-blue-600 justify-start"
                    : "bg-slate-200 dark:bg-slate-700 justify-end"
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </button>
            </div>
          </div>

          {/* Live Report Document Preview (matches PDF output) */}
          {showPreview && (
            <div className="px-4 sm:px-5 pb-5 pt-2 space-y-3">
              <div
                style={getBackgroundStyleObject(draftBg)}
                className={`relative rounded-xl border border-slate-200 p-4 sm:p-6 space-y-4 overflow-hidden shadow-inner text-slate-900 ${getPageSurfaceClasses(
                  draftCustom.pageStyle
                )}`}
              >
                {draftBg.preset === "custom_image" && draftBg.imageDataUrl && (
                  <img
                    src={draftBg.imageDataUrl}
                    alt=""
                    aria-hidden="true"
                    style={{ opacity: draftBg.imageOpacity }}
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  />
                )}

                <div className="relative z-10 space-y-4">
                  <div className="text-[11px] font-semibold text-slate-500">
                    {selectedFile.category} · {selectedFile.subject}
                  </div>

                  {draftCustom.hasCover ? (
                    <div
                      style={{ backgroundColor: draftCustom.headingColor }}
                      className="w-full py-3 px-4 text-center text-white font-extrabold text-base sm:text-lg"
                    >
                      {selectedFile.title}
                    </div>
                  ) : (
                    <h3
                      dir="auto"
                      style={{
                        color: draftCustom.headingColor,
                        borderColor: `${draftCustom.headingColor}55`,
                      }}
                      className="text-lg font-extrabold border-b-2 pb-2"
                    >
                      {selectedFile.title}
                    </h3>
                  )}

                  <div
                    style={{ fontSize: `${draftCustom.fontSize}px` }}
                    className={`${fontClass} leading-relaxed space-y-3.5`}
                  >
                    {draftContent
                      .replace(/\r\n/g, "\n")
                      .split(/(```[a-zA-Z0-9_+-]*\n[\s\S]*?```)/g)
                      .map((segment, segIdx) => {
                        if (!segment.trim()) return null;
                        if (segment.startsWith("```") && segment.endsWith("```")) {
                          const codeBody = segment
                            .replace(/^```[a-zA-Z0-9_+-]*\n?/, "")
                            .replace(/```$/, "")
                            .trimEnd();
                          return (
                            <pre
                              key={`code-${segIdx}`}
                              dir="ltr"
                              className="p-3.5 rounded-md border border-slate-300 bg-[#F7F9FB]/95 text-slate-900 font-code text-xs sm:text-[13px] overflow-x-auto leading-relaxed text-left whitespace-pre"
                            >
                              <code>{codeBody}</code>
                            </pre>
                          );
                        }

                        const blocks = segment
                          .split(/\n{2,}/)
                          .map((b) => b.replace(/^\s*[-_]{3,}\s*$/gm, "").trim())
                          .filter(Boolean);

                        return blocks.map((block, bIdx) => {
                          const lines = block.replace(/\*\*/g, "").split("\n");
                          const firstLine = lines[0]?.replace(/^#{1,3}\s+/, "").trim() || "";
                          const hasHeading =
                            lines.length > 1 &&
                            firstLine.length <= 74 &&
                            (firstLine.endsWith(":") ||
                              /^\d+[-.)]\s+/.test(firstLine) ||
                              /^#{1,3}\s+/.test(lines[0]));
                          const headingText = hasHeading ? firstLine : "";
                          const bodyLines = hasHeading ? lines.slice(1) : lines;
                          const bodyText = bodyLines.join("\n").trim();
                          if (!bodyText) return null;

                          const isLtrBox =
                            !/[\u0600-\u06FF]/.test(bodyText) &&
                            /[a-zA-Z0-9{}();=<>]/.test(bodyText);

                          return (
                            <div key={`blk-${segIdx}-${bIdx}`} className="space-y-1.5">
                              {headingText && (
                                <div
                                  dir="auto"
                                  style={{ color: draftCustom.headingColor }}
                                  className="font-extrabold text-sm sm:text-base"
                                >
                                  {headingText}
                                </div>
                              )}
                              <div
                                dir={isLtrBox ? "ltr" : "auto"}
                                style={{
                                  borderColor: draftCustom.headingColor,
                                  backgroundColor:
                                    draftBg.preset === "white"
                                      ? `${draftCustom.headingColor}0E`
                                      : "rgba(255,255,255,0.88)",
                                }}
                                className={`border-[1.5px] p-3.5 space-y-1 ${
                                  isLtrBox ? "text-left font-code text-xs sm:text-sm" : ""
                                }`}
                              >
                                {bodyLines.map((line, lIdx) => (
                                  <div key={lIdx} className="flex items-start gap-2.5">
                                    {draftCustom.lineNumbers && (
                                      <span className="text-[11px] text-slate-400 select-none tabular-nums w-5 shrink-0 pt-0.5">
                                        {String(lIdx + 1).padStart(2, "0")}
                                      </span>
                                    )}
                                    <span className="whitespace-pre-wrap break-words flex-1">
                                      {line || "\u00A0"}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        });
                      })}
                  </div>

                  {draftCustom.note.trim() && (
                    <div className="space-y-1">
                      <div
                        style={{ color: draftCustom.headingColor }}
                        className="font-extrabold text-sm"
                      >
                        ملاحظات:
                      </div>
                      <div
                        style={{ borderColor: draftCustom.headingColor }}
                        className="border-[1.5px] bg-white/90 p-3 text-xs sm:text-sm text-slate-800"
                      >
                        {draftCustom.note}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportPdf()}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تصدير PDF بهذا الشكل</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportPng()}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                  <span>حفظ كصورة</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Twin Bottom Action Buttons matching Screenshot 3 */}
      {selectedFile && draftCustom && (
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleSaveChanges}
            className="min-h-[50px] px-5 py-3 rounded-2xl bg-gradient-to-l from-[#3B82F6] to-[#1D4ED8] hover:from-[#2563EB] hover:to-[#1E40AF] text-white text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 cursor-pointer transition-all"
          >
            <Save className="w-4 h-4" />
            <span>حفظ التغييرات</span>
          </button>

          <button
            type="button"
            onClick={handleCancelChanges}
            className="min-h-[50px] px-5 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>إلغاء</span>
          </button>
        </div>
      )}

      {/* Smart Revision Modals */}
      <FlashcardsModal
        isOpen={activeToolModal?.type === "flashcards"}
        onClose={() => setActiveToolModal(null)}
        source={activeToolModal?.source || null}
        adminToken={adminToken}
        onRewardXp={onRewardXp}
      />
      <MindMapModal
        isOpen={activeToolModal?.type === "mindmap"}
        onClose={() => setActiveToolModal(null)}
        source={activeToolModal?.source || null}
        adminToken={adminToken}
      />
      <TimedExamModal
        isOpen={activeToolModal?.type === "exam"}
        onClose={() => setActiveToolModal(null)}
        source={activeToolModal?.source || null}
        adminToken={adminToken}
        onRewardXp={onRewardXp}
      />
      <FriendChallengeModal
        isOpen={activeToolModal?.type === "challenge"}
        onClose={() => setActiveToolModal(null)}
        source={activeToolModal?.source || null}
        currentUid={currentUid}
        playerName={playerName}
        adminToken={adminToken}
        onRewardXp={onRewardXp}
      />
      <LessonChatModal
        isOpen={activeToolModal?.type === "chat"}
        onClose={() => setActiveToolModal(null)}
        subject={activeToolModal?.source.subject || "عام"}
        lessonTitle={activeToolModal?.source.title || ""}
        lessonContext={activeToolModal?.source.content || ""}
        currentUid={currentUid}
        adminToken={adminToken}
        onSaveToSources={onSaveToSources}
        onRewardXp={onRewardXp}
      />
    </div>
  );
}
