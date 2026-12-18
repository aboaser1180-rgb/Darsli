import {
  AudioLines,
  BookmarkPlus,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileDown,
  FileText,
  Globe,
  HelpCircle,
  History,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Pencil,
  PenLine,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Share2,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type {
  AskResult,
  FileCategory,
  LessonChatMessage,
  LessonChatQuickCheck,
  LessonChatToolMode,
  LessonExplanationLevel,
  LessonPosterPayload,
  SavedSmartChatSession,
} from "../types";
import { getClientId } from "../utils/clientIdentity";
import {
  buildLessonStudyCanvases,
  exportCanvasesAsPdf,
  renderLessonPosterToPngDataUrl,
} from "../utils/studyExporter";

interface AttachedLessonMedia {
  name: string;
  mimeType: string;
  base64: string;
  isPdf: boolean;
  previewUrl?: string;
}

interface LessonChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  subject: string;
  lessonTitle?: string;
  lessonContext: string;
  currentUid?: string;
  adminToken?: string | null;
  initialImage?: { name: string; mimeType: string; base64: string; previewUrl?: string } | null;
  initialDocument?: { name: string; mimeType: string; base64: string } | null;
  onSaveToSources?: (params: {
    title: string;
    subject: string;
    category: FileCategory;
    content: string;
  }) => void;
  onRewardXp?: (points: number, countAsSolved?: boolean) => void;
}

const CHAT_HISTORY_STORAGE_PREFIX = "darsli_smart_chats_v1";

function getChatHistoryStorageKey(currentUid?: string): string {
  const scope = currentUid && currentUid.trim() ? currentUid.trim() : "guest";
  return `${CHAT_HISTORY_STORAGE_PREFIX}_${scope}`;
}

function loadSavedChatSessions(currentUid?: string): SavedSmartChatSession[] {
  try {
    const raw = localStorage.getItem(getChatHistoryStorageKey(currentUid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

function persistSavedChatSessions(
  sessions: SavedSmartChatSession[],
  currentUid?: string
) {
  try {
    localStorage.setItem(
      getChatHistoryStorageKey(currentUid),
      JSON.stringify(sessions.slice(0, 20))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function readFileAsBase64(file: File): Promise<{ base64: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const idx = dataUrl.indexOf(",");
      resolve({
        base64: idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl,
        dataUrl,
      });
    };
    reader.onerror = () => reject(new Error("تعذر قراءة الملف"));
    reader.readAsDataURL(file);
  });
}

async function readCompressedImageIfNeeded(
  file: File
): Promise<{ base64: string; dataUrl: string; mimeType: string }> {
  const raw = await readFileAsBase64(file);
  if (file.size <= 220 * 1024) {
    return { ...raw, mimeType: file.type || "image/jpeg" };
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = raw.dataUrl;
    });
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ...raw, mimeType: file.type || "image/jpeg" };
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    const idx = dataUrl.indexOf(",");
    return {
      base64: idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl,
      dataUrl,
      mimeType: "image/jpeg",
    };
  } catch {
    return { ...raw, mimeType: file.type || "image/jpeg" };
  }
}

function isSafeExternalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function nowTimeLabel(): string {
  try {
    return new Date().toLocaleTimeString("ar-SA", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function extractFollowUpsAndCleanText(raw: string): {
  cleanText: string;
  followUps: string[];
  keyTakeaway: string;
} {
  let cleanText = raw || "";
  let followUps: string[] = [];

  const fullMatch = cleanText.match(/<!--\s*FOLLOWUPS:\s*(\[[\s\S]*?\])\s*-->/);
  if (fullMatch) {
    try {
      const arr = JSON.parse(fullMatch[1]);
      if (Array.isArray(arr)) {
        followUps = arr
          .slice(0, 3)
          .map((item) => String(item).trim())
          .filter(Boolean);
      }
    } catch {
      // Ignore malformed comment JSON
    }
    cleanText = cleanText.replace(fullMatch[0], "").trim();
  } else {
    // Strip incomplete trailing HTML comment while streaming
    const partialIdx = cleanText.indexOf("<!--");
    if (partialIdx !== -1) {
      cleanText = cleanText.slice(0, partialIdx).trimEnd();
    }
  }

  let keyTakeaway = "";
  const takeawayMatch = cleanText.match(
    />\s*\*?\*?الخلاصة(?:\s+الذهبية|\s+السريعة)?:\*?\*?\s*(.+)/
  );
  if (takeawayMatch?.[1]) {
    keyTakeaway = takeawayMatch[1].replace(/\*\*/g, "").trim();
  }

  return { cleanText, followUps, keyTakeaway };
}

function formatReplyTextForDocument(rawText: string, keyTakeaway?: string): string {
  const { cleanText } = extractFollowUpsAndCleanText(rawText);
  const segments = cleanText.replace(/\r\n/g, "\n").split(/(```[a-zA-Z0-9_+-]*\n[\s\S]*?```)/g);

  const formattedSegments = segments
    .map((segment) => {
      if (!segment.trim()) return "";
      if (segment.startsWith("```") && segment.endsWith("```")) {
        // Keep fenced code blocks completely intact with indentation preserved
        return segment.trim();
      }
      const cleanedLines = segment.split("\n").map((line) => {
        const trimmed = line.trim();
        if (!trimmed || /^-{3,}$/.test(trimmed)) return "";
        if (/^#{1,3}\s+/.test(trimmed)) {
          const heading = trimmed.replace(/^#{1,3}\s+/, "").replace(/\*\*/g, "").trim();
          return `\n${heading.endsWith(":") ? heading : `${heading}:`}`;
        }
        if (/^>\s*/.test(trimmed)) {
          return trimmed.replace(/^>\s*/, "").replace(/\*\*/g, "");
        }
        return trimmed.replace(/\*\*/g, "").replace(/`([^`]+)`/g, "$1");
      });
      return cleanedLines.join("\n");
    })
    .filter(Boolean);

  const normalized = formattedSegments
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (keyTakeaway && !normalized.includes(keyTakeaway)) {
    return `${normalized}\n\nالخلاصة:\n${keyTakeaway}`.trim();
  }
  return normalized;
}

function inferCleanDocumentTitle(
  replies: LessonChatMessage[],
  lessonTitle: string,
  subject: string
): string {
  if (lessonTitle.trim()) return lessonTitle.trim();
  for (let i = replies.length - 1; i >= 0; i--) {
    const { cleanText } = extractFollowUpsAndCleanText(replies[i].text);
    const headingMatch = cleanText.match(/^#{1,3}\s+(.+)$/m);
    if (headingMatch?.[1]) {
      return headingMatch[1].replace(/\*\*/g, "").trim().slice(0, 70);
    }
  }
  return subject && subject !== "عام" ? `حل وملخص ${subject}` : "حل وملخص الدرس";
}

function renderInlineFormatting(line: string): ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return (
        <strong key={idx} className="font-extrabold text-slate-950 dark:text-white">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code
          key={idx}
          dir="ltr"
          className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-blue-700 dark:text-blue-300 font-mono text-[12px]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{token}</span>;
  });
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isMarkdownTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(trimmed);
}

function FormattedChatText({ text }: { text: string }) {
  const [copiedCodeIdx, setCopiedCodeIdx] = useState<number | null>(null);
  const { cleanText } = extractFollowUpsAndCleanText(text);
  const blocks = cleanText.split(/(```[\s\S]*?```)/g);

  const copyCode = async (code: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCodeIdx(idx);
      setTimeout(() => setCopiedCodeIdx(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-2.5 text-sm leading-relaxed">
      {blocks.map((block, bIdx) => {
        if (block.startsWith("```") && block.endsWith("```")) {
          const langMatch = block.match(/^```([a-zA-Z0-9_+-]+)\n/);
          const lang = langMatch?.[1] || "كود / صيغة";
          const inner = block.slice(3, -3).replace(/^[a-zA-Z0-9_+-]+\n/, "").trim();
          return (
            <div
              key={bIdx}
              className="rounded-xl bg-slate-900 text-slate-100 border border-slate-700 overflow-hidden my-2"
            >
              <div className="px-3 py-1.5 bg-slate-800/90 border-b border-slate-700 flex items-center justify-between text-[11px] text-slate-300">
                <span className="font-mono">{lang}</span>
                <button
                  type="button"
                  onClick={() => void copyCode(inner, bIdx)}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer font-bold"
                >
                  {copiedCodeIdx === bIdx ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ</span>
                    </>
                  )}
                </button>
              </div>
              <pre dir="ltr" className="p-3 text-xs font-mono overflow-x-auto leading-relaxed">
                <code>{inner}</code>
              </pre>
            </div>
          );
        }

        const lines = block.replace(/\r\n/g, "\n").split("\n");
        const renderedLines: ReactNode[] = [];
        let i = 0;

        while (i < lines.length) {
          const line = lines[i].trim();

          if (!line) {
            renderedLines.push(<div key={`sp-${i}`} className="h-1" />);
            i++;
            continue;
          }

          // Detect Markdown table
          if (
            line.includes("|") &&
            i + 1 < lines.length &&
            isMarkdownTableSeparator(lines[i + 1])
          ) {
            const headers = parseTableRow(line);
            i += 2;
            const rows: string[][] = [];
            while (i < lines.length && lines[i].trim().includes("|")) {
              rows.push(parseTableRow(lines[i]));
              i++;
            }
            renderedLines.push(
              <div
                key={`tbl-${i}`}
                className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700 my-2"
              >
                <table className="w-full text-xs sm:text-sm text-right border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                    <tr>
                      {headers.map((h, hIdx) => (
                        <th
                          key={hIdx}
                          className="px-3 py-2 font-extrabold border-b border-slate-200 dark:border-slate-700 whitespace-nowrap"
                        >
                          {renderInlineFormatting(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="bg-white dark:bg-slate-900/80 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        {headers.map((_, cIdx) => (
                          <td
                            key={cIdx}
                            className="px-3 py-2 text-slate-700 dark:text-slate-200 align-top"
                          >
                            {renderInlineFormatting(row[cIdx] || "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
            continue;
          }

          if (/^#{1,3}\s+/.test(line)) {
            const heading = line.replace(/^#{1,3}\s+/, "");
            renderedLines.push(
              <h4
                key={`h-${i}`}
                className="text-sm sm:text-[15px] font-extrabold text-blue-700 dark:text-blue-300 pt-1.5"
              >
                {renderInlineFormatting(heading)}
              </h4>
            );
            i++;
            continue;
          }

          if (/^>\s?/.test(line)) {
            const quoteText = line.replace(/^>\s?/, "");
            renderedLines.push(
              <div
                key={`q-${i}`}
                className="rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 px-3 py-2 text-xs sm:text-sm text-amber-950 dark:text-amber-100"
              >
                {renderInlineFormatting(quoteText)}
              </div>
            );
            i++;
            continue;
          }

          if (/^[-*•]\s+/.test(line)) {
            const itemText = line.replace(/^[-*•]\s+/, "");
            renderedLines.push(
              <div key={`ul-${i}`} className="flex items-start gap-2 pr-1">
                <span
                  aria-hidden="true"
                  className="mt-2 w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0"
                />
                <span className="flex-1">{renderInlineFormatting(itemText)}</span>
              </div>
            );
            i++;
            continue;
          }

          const numbered = line.match(/^(\d+[.)])\s+(.*)$/);
          if (numbered) {
            renderedLines.push(
              <div key={`ol-${i}`} className="flex items-start gap-2 pr-1">
                <span className="text-xs font-extrabold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5 shrink-0">
                  {numbered[1]}
                </span>
                <span className="flex-1">{renderInlineFormatting(numbered[2])}</span>
              </div>
            );
            i++;
            continue;
          }

          renderedLines.push(
            <p key={`p-${i}`} className="text-slate-800 dark:text-slate-200">
              {renderInlineFormatting(line)}
            </p>
          );
          i++;
        }

        return (
          <div key={bIdx} className="space-y-1.5">
            {renderedLines}
          </div>
        );
      })}
    </div>
  );
}

function InlineQuickCheckCard({
  quickCheck,
  onCorrect,
}: {
  quickCheck: LessonChatQuickCheck;
  onCorrect: () => void;
}) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const answered = selectedIdx !== null;
  const isRight = selectedIdx === quickCheck.correctIndex;

  const handleSelect = (idx: number) => {
    if (answered) return;
    setSelectedIdx(idx);
    if (idx === quickCheck.correctIndex) {
      onCorrect();
    }
  };

  return (
    <div className="mt-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-blue-200 dark:border-blue-800/70 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-blue-700 dark:text-blue-300">
        <span className="inline-flex items-center gap-1.5">
          <HelpCircle className="w-4 h-4 shrink-0" />
          <span>تحقق سريع من فهمك</span>
        </span>
        {answered && (
          <span
            className={`inline-flex items-center gap-1 font-extrabold ${
              isRight
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-red-700 dark:text-red-400"
            }`}
          >
            {isRight ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>إجابة صحيحة (+15 XP)</span>
              </>
            ) : (
              <>
                <XCircle className="w-3.5 h-3.5" />
                <span>راجع التوضيح</span>
              </>
            )}
          </span>
        )}
      </div>

      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
        {quickCheck.question}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {quickCheck.options.map((opt, idx) => {
          const isThisSelected = selectedIdx === idx;
          const isThisCorrect = quickCheck.correctIndex === idx;
          let cls =
            "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-blue-400";
          if (answered) {
            if (isThisCorrect) {
              cls =
                "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 font-bold";
            } else if (isThisSelected) {
              cls =
                "border-red-400 bg-red-50 dark:bg-red-950/50 text-red-900 dark:text-red-200";
            }
          }
          return (
            <button
              key={idx}
              type="button"
              disabled={answered}
              onClick={() => handleSelect(idx)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-right text-xs transition-colors cursor-pointer ${cls}`}
            >
              {opt}
            </button>
          );
        })}
      </div>

      {answered && quickCheck.explanation && (
        <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-2.5">
          <span className="font-extrabold text-slate-900 dark:text-slate-100">التوضيح: </span>
          {quickCheck.explanation}
        </p>
      )}
    </div>
  );
}

export function LessonChatModal({
  isOpen,
  onClose,
  subject,
  lessonTitle = "",
  lessonContext,
  currentUid,
  adminToken = null,
  initialImage = null,
  initialDocument = null,
  onSaveToSources,
  onRewardXp,
}: LessonChatModalProps) {
  const [toolMode, setToolMode] = useState<LessonChatToolMode>("lesson");
  const [explanationLevel, setExplanationLevel] =
    useState<LessonExplanationLevel>("balanced");
  const [deepThink, setDeepThink] = useState(false);
  // Keep the chat space clean on open; reveal compact tool strip on + tap
  const [showPlusOptions, setShowPlusOptions] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [savedSessions, setSavedSessions] = useState<SavedSmartChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>(
    () => `chat-${Date.now()}`
  );
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string, boolean>>({});
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [isDictating, setIsDictating] = useState(false);
  const [isVoiceChatActive, setIsVoiceChatActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [chatAttachment, setChatAttachment] = useState<AttachedLessonMedia | null>(null);
  const [messages, setMessages] = useState<LessonChatMessage[]>([]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const voiceModeRef = useRef(false);

  const showToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(null), 2400);
  };

  const buildWelcomeMessage = (hasContext: boolean): LessonChatMessage => ({
    id: "welcome",
    role: "assistant",
    toolMode: "lesson",
    createdAtLabel: nowTimeLabel(),
    text: hasContext
      ? `### أهلاً بك في المحادثة الذكية للدرس\nأنا جاهز لمناقشتك بذكاء وعمق حول **"${lessonTitle || "الدرس الحالي"}"**.\n- اختر أسلوب الشرح المناسب بالأعلى أو فعّل **تفكير عميق** للمسائل الصعبة والتحليلات.\n- أجبني من الدرس مباشرة، أنشئ جداول مقارنة أو ملصقات توضيحية، أو اختبر فهمك فوراً.`
      : `### أهلاً بك في المحادثة الذكية\nاسألني أي سؤال دراسي أو برمجي أو علمي مباشرة، أو ارفع ملف **PDF** أو **صورة** للدرس لأشرحه لك وأجاوبك من محتواه خطوة بخطوة.\n- فعّل **تفكير عميق** للمسائل المعقدة، أو اضغط **+** في الأسفل لأدوات الملصق والكتابة والبحث في الويب.`,
    followUps: hasContext
      ? [
          "لخّص أهم أفكار الدرس في جدول ونقاط واضحة",
          "ما أهم الأسئلة المتوقعة في الاختبار؟",
        ]
      : [
          "اشرح لي قاعدة رياضية أو علمية خطوة بخطوة",
          "ساعدني في تنظيم خطة مذاكرة ذكية",
        ],
  });

  // Clear in-memory chat state when switching signed-in user or returning to guest mode
  useEffect(() => {
    setMessages([]);
    setSavedSessions(loadSavedChatSessions(currentUid));
    setActiveSessionId(`chat-${Date.now()}`);
    setShowHistoryDrawer(false);
  }, [currentUid]);

  // Initialize welcome message and load history whenever modal opens
  useEffect(() => {
    if (!isOpen) {
      voiceModeRef.current = false;
      setIsVoiceChatActive(false);
      setIsDictating(false);
      setVoiceStatus(null);
      setShowHistoryDrawer(false);
      abortControllerRef.current?.abort();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      return;
    }

    setShowPlusOptions(false);
    setSavedSessions(loadSavedChatSessions(currentUid));

    if (initialDocument) {
      setChatAttachment({
        name: initialDocument.name,
        mimeType: initialDocument.mimeType,
        base64: initialDocument.base64,
        isPdf: true,
      });
    } else if (initialImage) {
      setChatAttachment({
        name: initialImage.name,
        mimeType: initialImage.mimeType,
        base64: initialImage.base64,
        isPdf: false,
        previewUrl: initialImage.previewUrl,
      });
    }

    const hasContext = Boolean(lessonContext.trim() || initialDocument || initialImage);
    setMessages((prev) => (prev.length > 0 ? prev : [buildWelcomeMessage(hasContext)]));
  }, [isOpen, lessonTitle, lessonContext, initialDocument, initialImage, currentUid]);

  // Persist non-empty conversation threads into localStorage (scoped per user/guest)
  useEffect(() => {
    const hasUserTurns = messages.some((m) => m.role === "user");
    const isStillStreaming = messages.some((m) => m.isStreaming);
    if (!hasUserTurns || isStillStreaming) return;

    const firstUserText =
      messages.find((m) => m.role === "user")?.text.slice(0, 48) || `ملخص ${subject}`;
    const sessionTitle = lessonTitle ? `${lessonTitle}` : firstUserText;
    const cleanMessages = messages.map((m) => ({
      ...m,
      imageDataUrl: undefined,
      isStreaming: false,
    }));

    setSavedSessions((prev) => {
      const updated: SavedSmartChatSession = {
        id: activeSessionId,
        title: sessionTitle,
        subject,
        updatedAt: new Date().toLocaleDateString("ar-SA"),
        messages: cleanMessages,
      };
      const filtered = prev.filter((s) => s.id !== activeSessionId);
      const next = [updated, ...filtered].slice(0, 20);
      persistSavedChatSessions(next, currentUid);
      return next;
    });
  }, [messages, activeSessionId, lessonTitle, subject, currentUid]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  if (!isOpen) return null;

  const speakArabicText = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const { cleanText } = extractFollowUpsAndCleanText(text);
    const cleaned = cleanText
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[*#_`|>-]/g, " ")
      .slice(0, 800);
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = "ar-SA";
    utterance.rate = 1.02;
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utterance);
  };

  const stopSpeaking = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  const stopGenerating = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setLoading(false);
    setMessages((prev) =>
      prev.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m))
    );
  };

  const handleAttachmentPick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    const isPdf =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    const isImg = file.type.startsWith("image/");
    if (!isPdf && !isImg) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          text: "يرجى اختيار ملف PDF أو صورة للدرس.",
          createdAtLabel: nowTimeLabel(),
        },
      ]);
      return;
    }

    try {
      const loaded = isPdf
        ? { ...(await readFileAsBase64(file)), mimeType: "application/pdf" }
        : await readCompressedImageIfNeeded(file);
      setChatAttachment({
        name: file.name,
        mimeType: loaded.mimeType,
        base64: loaded.base64,
        isPdf,
        previewUrl: isImg ? loaded.dataUrl : undefined,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `attach-${Date.now()}`,
          role: "assistant",
          createdAtLabel: nowTimeLabel(),
          text: `تم إرفاق **"${file.name}"** بنجاح. اكتب سؤالك أو اضغط **"حل الواجب بالتفصيل"** أدناه.`,
          followUps: [
            "حل الواجب أو المسائل الموجودة في هذا الملف بالتفصيل",
            "لخّص محتوى هذا الملف في نقاط وجدول منظم",
            "توقع أهم أسئلة الاختبار من هذا الملف",
          ],
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          text: "تعذر قراءة الملف المختار.",
          createdAtLabel: nowTimeLabel(),
        },
      ]);
    }
  };

  const sendMessage = async (
    overrideText?: string,
    overrideMode?: LessonChatToolMode,
    speakReply = false,
    opts?: {
      overrideLevel?: LessonExplanationLevel;
      requestQuickCheck?: boolean;
      forceDeepThink?: boolean;
      baseHistory?: LessonChatMessage[];
    }
  ) => {
    const trimmed = (overrideText ?? input).trim();
    const activeMode = overrideMode ?? toolMode;
    const activeLevel = opts?.overrideLevel ?? explanationLevel;
    const activeDeepThink = opts?.forceDeepThink ?? deepThink;
    if (!trimmed && activeMode !== "poster") return;
    if (loading) return;

    const userDisplayText =
      trimmed ||
      (activeMode === "poster" ? "أنشئ ملصقاً توضيحياً يلخص الدرس" : "");

    const userMsg: LessonChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: userDisplayText,
      toolMode: activeMode,
      deepThink: activeDeepThink,
      createdAtLabel: nowTimeLabel(),
    };

    const startingMessages = opts?.baseHistory ?? messages;
    const nextHistory = [...startingMessages, userMsg];
    setMessages(nextHistory);
    if (!overrideText) setInput("");
    setLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      if (activeMode === "poster") {
        const res = await fetch("/api/lesson-poster", {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            "X-Client-Id": getClientId(),
            ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
          },
          body: JSON.stringify({
            prompt: userDisplayText,
            subject,
            lessonContext: lessonContext || "",
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "تعذر إنشاء الملصق التوضيحي");

        const posterPayload = data.poster as LessonPosterPayload;
        const imageDataUrl = await renderLessonPosterToPngDataUrl(posterPayload);
        const replyText = `تم تصميم الملصق التوضيحي **"${posterPayload.title}"**. يمكنك حفظه كصورة عالية الجودة أو مشاركته مباشرة.`;

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            toolMode: "poster",
            text: replyText,
            imageDataUrl,
            keyTakeaway: posterPayload.highlightTip,
            createdAtLabel: nowTimeLabel(),
          },
        ]);
        if (speakReply) speakArabicText(replyText);
        onRewardXp?.(15, false);
        return;
      }

      const activeAttachment = chatAttachment;
      const conversationTurns = nextHistory.filter(
        (m) =>
          m.id !== "welcome" &&
          !m.id.startsWith("attach-") &&
          !m.id.startsWith("err-") &&
          !m.isStreaming &&
          m.text.trim()
      );
      const requestPayload = {
        messages: conversationTurns.map((m) => ({ role: m.role, text: m.text })),
        subject,
        lessonContext,
        toolMode: activeMode,
        explanationLevel: activeLevel,
        deepThink: activeDeepThink,
        requestQuickCheck: Boolean(opts?.requestQuickCheck),
        imageBase64:
          activeAttachment && !activeAttachment.isPdf ? activeAttachment.base64 : "",
        imageMimeType:
          activeAttachment && !activeAttachment.isPdf
            ? activeAttachment.mimeType
            : "image/jpeg",
        documentBase64: activeAttachment?.isPdf ? activeAttachment.base64 : "",
        documentMimeType: activeAttachment?.isPdf
          ? activeAttachment.mimeType
          : "application/pdf",
      };

      // Use structured JSON route when interactive quiz card is requested
      if (opts?.requestQuickCheck) {
        const res = await fetch("/api/lesson-chat", {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            "X-Client-Id": getClientId(),
            ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
          },
          body: JSON.stringify(requestPayload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "تعذر التواصل مع المساعد الذكي");

        const replyText = String(data.reply || "").trim();
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            toolMode: activeMode,
            deepThink: activeDeepThink,
            text: replyText,
            keyTakeaway: typeof data.keyTakeaway === "string" ? data.keyTakeaway : "",
            followUps: Array.isArray(data.followUps) ? data.followUps : [],
            quickCheck: data.quickCheck,
            sources: Array.isArray(data.sources) ? data.sources : [],
            createdAtLabel: nowTimeLabel(),
          },
        ]);
        if (speakReply && replyText) speakArabicText(replyText);
        onRewardXp?.(10, false);
        return;
      }

      // Real-time SSE Streaming Smart Chat
      const assistantId = `a-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: assistantId,
          role: "assistant",
          toolMode: activeMode,
          deepThink: activeDeepThink,
          text: "",
          thoughtSummary: "",
          isStreaming: true,
          createdAtLabel: nowTimeLabel(),
        },
      ]);

      const streamRes = await fetch("/api/lesson-chat-stream", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "X-Client-Id": getClientId(),
          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        },
        body: JSON.stringify(requestPayload),
      });

      if (!streamRes.ok || !streamRes.body) {
        const errData = await streamRes.json().catch(() => ({}));
        throw new Error(errData.error || "تعذر بدء البث الذكي");
      }

      const reader = streamRes.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulatedText = "";
      let accumulatedThought = "";
      let finalSources: Array<{ url: string; title?: string }> = [];

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;

          try {
            const evt = JSON.parse(jsonStr) as {
              type: string;
              text?: string;
              error?: string;
              sources?: Array<{ url: string; title?: string }>;
            };
            if (evt.type === "delta" && evt.text) {
              accumulatedText += evt.text;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, text: accumulatedText } : m
                )
              );
            } else if (evt.type === "thought" && evt.text) {
              accumulatedThought += evt.text;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, thoughtSummary: accumulatedThought }
                    : m
                )
              );
            } else if (evt.type === "done") {
              if (Array.isArray(evt.sources)) {
                finalSources = evt.sources;
              }
            } else if (evt.type === "error") {
              throw new Error(evt.error || "حدث خطأ أثناء التوليد");
            }
          } catch (parseErr) {
            if (parseErr instanceof Error && parseErr.message !== "Unexpected end of JSON input") {
              throw parseErr;
            }
          }
        }
      }

      let { cleanText, followUps, keyTakeaway } =
        extractFollowUpsAndCleanText(accumulatedText);

      // Automatic non-streaming fallback if SSE stream completed with empty text
      if (!cleanText) {
        const fallbackRes = await fetch("/api/lesson-chat", {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            "X-Client-Id": getClientId(),
            ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
          },
          body: JSON.stringify(requestPayload),
        });
        const fallbackData = await fallbackRes.json().catch(() => ({}));
        if (!fallbackRes.ok) {
          throw new Error(fallbackData.error || "تعذر استلام الحل، يرجى إعادة المحاولة.");
        }
        const extracted = extractFollowUpsAndCleanText(
          String(fallbackData.reply || "").trim()
        );
        cleanText = extracted.cleanText;
        if (Array.isArray(fallbackData.followUps) && fallbackData.followUps.length > 0) {
          followUps = fallbackData.followUps;
        } else if (extracted.followUps.length > 0) {
          followUps = extracted.followUps;
        }
        if (typeof fallbackData.keyTakeaway === "string" && fallbackData.keyTakeaway) {
          keyTakeaway = fallbackData.keyTakeaway;
        } else if (extracted.keyTakeaway) {
          keyTakeaway = extracted.keyTakeaway;
        }
        if (Array.isArray(fallbackData.sources) && fallbackData.sources.length > 0) {
          finalSources = fallbackData.sources;
        }
      }

      if (!cleanText) {
        throw new Error("لم يتم استلام إجابة من الخادم. يرجى المحاولة مرة أخرى.");
      }

      const finalReplyText = cleanText;

      const resolvedFollowUps =
        followUps.length > 0
          ? followUps
          : [
              "أعطني مثالاً تطبيقياً على هذه النقطة",
              "اختبر فهمي بسؤال سريع",
            ];

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                text: finalReplyText,
                keyTakeaway,
                followUps: resolvedFollowUps,
                sources: finalSources,
                isStreaming: false,
              }
            : m
        )
      );

      if (speakReply && finalReplyText) {
        speakArabicText(finalReplyText);
      }
      onRewardXp?.(10, false);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setMessages((prev) =>
          prev.map((m) =>
            m.isStreaming
              ? {
                  ...m,
                  text: m.text || "تم إيقاف التوليد.",
                  isStreaming: false,
                }
              : m
          )
        );
        return;
      }
      const errMsg = err instanceof Error ? err.message : "حدث خطأ غير متوقع";
      setMessages((prev) => [
        ...prev.filter((m) => !(m.isStreaming && !m.text)),
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          text: errMsg,
          createdAtLabel: nowTimeLabel(),
        },
      ]);
    } finally {
      abortControllerRef.current = null;
      setLoading(false);
    }
  };

  const handleRegenerateLatest = () => {
    if (loading) return;
    const lastUserIdx = [...messages]
      .reverse()
      .findIndex((m) => m.role === "user");
    if (lastUserIdx === -1) return;
    const actualIdx = messages.length - 1 - lastUserIdx;
    const targetUserMsg = messages[actualIdx];
    const historyBefore = messages.slice(0, actualIdx);
    void sendMessage(
      targetUserMsg.text,
      targetUserMsg.toolMode ?? toolMode,
      false,
      {
        forceDeepThink: true,
        baseHistory: historyBefore,
      }
    );
  };

  const handleSaveEditedMessage = (msgId: string) => {
    const trimmed = editingText.trim();
    if (!trimmed || loading) return;
    const idx = messages.findIndex((m) => m.id === msgId);
    if (idx === -1) return;
    const targetMsg = messages[idx];
    const historyBefore = messages.slice(0, idx);
    setEditingMsgId(null);
    setEditingText("");
    void sendMessage(trimmed, targetMsg.toolMode ?? toolMode, false, {
      baseHistory: historyBefore,
    });
  };

  const startSpeechCapture = (forVoiceChat: boolean) => {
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
      setVoiceStatus("المتصفح الحالي لا يدعم الإملاء الصوتي. يمكنك الكتابة في المربع مباشرة.");
      setTimeout(() => setVoiceStatus(null), 3500);
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }

    try {
      const rec = new SpeechRecognitionCtor() as {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: (event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      rec.lang = "ar-SA";
      rec.continuous = false;
      rec.interimResults = false;

      let captured = "";
      rec.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i++) {
          parts.push(event.results[i][0].transcript);
        }
        captured = parts.join(" ").trim();
        if (!forVoiceChat && captured) {
          setInput((prev) => `${prev ? prev + " " : ""}${captured}`.trim());
        }
      };

      rec.onerror = () => {
        setIsDictating(false);
        if (forVoiceChat) {
          setIsVoiceChatActive(false);
          voiceModeRef.current = false;
          setVoiceStatus("تعذر التقاط الصوت. تأكد من صلاحية الميكروفون.");
          setTimeout(() => setVoiceStatus(null), 3000);
        }
      };

      rec.onend = () => {
        setIsDictating(false);
        if (forVoiceChat && voiceModeRef.current) {
          setIsVoiceChatActive(false);
          voiceModeRef.current = false;
          setVoiceStatus(null);
          if (captured) {
            void sendMessage(captured, toolMode, true);
          }
        }
      };

      rec.start();
      recognitionRef.current = rec;
      if (forVoiceChat) {
        voiceModeRef.current = true;
        setIsVoiceChatActive(true);
        setVoiceStatus("أتحدث معك... تكلّم بسؤالك الآن");
      } else {
        setIsDictating(true);
        setVoiceStatus("جاري الاستماع لصوتك...");
      }
    } catch {
      setIsDictating(false);
      setIsVoiceChatActive(false);
    }
  };

  const toggleMicDictation = () => {
    if (isDictating) {
      setIsDictating(false);
      setVoiceStatus(null);
      try {
        recognitionRef.current?.stop();
      } catch {}
      return;
    }
    startSpeechCapture(false);
  };

  const toggleVoiceConversation = () => {
    if (isVoiceChatActive) {
      voiceModeRef.current = false;
      setIsVoiceChatActive(false);
      setVoiceStatus(null);
      try {
        recognitionRef.current?.stop();
      } catch {}
      return;
    }
    stopSpeaking();
    startSpeechCapture(true);
  };

  const selectToolOption = (nextMode: LessonChatToolMode) => {
    const resolved = toolMode === nextMode ? "lesson" : nextMode;
    setToolMode(resolved);
    setShowPlusOptions(false);
    if (resolved === "poster" && !input.trim()) {
      setInput("أنشئ صورة أو ملصقاً توضيحياً يلخص أهم أفكار الدرس");
    } else if (resolved === "write_edit" && !input.trim()) {
      setInput("ساعدني في كتابة أو تعديل إجابة هذا الواجب: ");
    } else if (resolved === "web_search" && !input.trim()) {
      setInput("ابحث في الويب عن معلومة إضافية حول: ");
    }
  };

  const downloadDataUrl = (dataUrl: string, name: string) => {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${name}.png`;
    a.click();
  };

  const sharePosterDataUrl = async (dataUrl: string, title: string) => {
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], "lesson_poster.png", { type: "image/png" });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title, files: [file] });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title, text: title });
        return;
      }
    } catch {}
    downloadDataUrl(dataUrl, "lesson_poster");
  };

  const handleCopyMessage = async (msg: LessonChatMessage) => {
    try {
      const { cleanText } = extractFollowUpsAndCleanText(msg.text);
      const full = msg.keyTakeaway
        ? `${cleanText}\n\nالخلاصة: ${msg.keyTakeaway}`
        : cleanText;
      await navigator.clipboard.writeText(full);
      setCopiedMessageId(msg.id);
      setTimeout(() => setCopiedMessageId(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const getCleanAssistantReplies = () =>
    messages.filter(
      (m) =>
        m.role === "assistant" &&
        m.id !== "welcome" &&
        !m.id.startsWith("attach-") &&
        !m.id.startsWith("err-") &&
        !m.isStreaming &&
        m.text.trim().length > 0
    );

  const handleSaveConversationOrReply = (singleMsg?: LessonChatMessage) => {
    if (!onSaveToSources) return;
    if (singleMsg) {
      const cleanBody = formatReplyTextForDocument(singleMsg.text, singleMsg.keyTakeaway);
      if (!cleanBody) {
        showToast("لا يوجد حل مكتمل للحفظ بعد");
        return;
      }
      const cleanTitle = inferCleanDocumentTitle([singleMsg], lessonTitle, subject);
      onSaveToSources({
        title: cleanTitle,
        subject,
        category: "واجب",
        content: cleanBody,
      });
      showToast("تم حفظ الحل المرتب في مصادرك");
      return;
    }

    const assistantReplies = getCleanAssistantReplies();
    if (assistantReplies.length === 0) {
      showToast("أرسل سؤالك وانتظر الحل أولاً للحفظ");
      return;
    }

    const cleanBody = assistantReplies
      .map((m) => formatReplyTextForDocument(m.text, m.keyTakeaway))
      .filter(Boolean)
      .join("\n\n");

    const cleanTitle = inferCleanDocumentTitle(assistantReplies, lessonTitle, subject);
    onSaveToSources({
      title: cleanTitle,
      subject,
      category: "واجب",
      content: cleanBody,
    });
    showToast("تم حفظ الحل المرتب في مصادرك");
  };

  const handleExportChatPdf = () => {
    const assistantReplies = getCleanAssistantReplies();
    if (assistantReplies.length === 0) {
      showToast("أرسل سؤالك وانتظر الحل أولاً لتصديره كملف PDF");
      return;
    }

    const title = inferCleanDocumentTitle(assistantReplies, lessonTitle, subject);
    const steps: Array<{ stepTitle: string; explanation: string }> = [];

    assistantReplies.forEach((m) => {
      const formatted = formatReplyTextForDocument(m.text);
      const segments = formatted.split(/(```[a-zA-Z0-9_+-]*\n[\s\S]*?```)/g);
      let pendingHeading = "";

      segments.forEach((segment) => {
        if (!segment.trim()) return;
        if (segment.startsWith("```") && segment.endsWith("```")) {
          steps.push({
            stepTitle: pendingHeading || "Full Project Code",
            explanation: segment.trim(),
          });
          pendingHeading = "";
          return;
        }

        const blocks = segment
          .split(/\n{2,}/)
          .map((b) => b.trim())
          .filter(Boolean);

        blocks.forEach((block) => {
          const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
          if (lines.length === 1 && lines[0].endsWith(":") && lines[0].length <= 68) {
            pendingHeading = lines[0].slice(0, -1);
            return;
          }
          if (lines.length >= 2 && lines[0].endsWith(":") && lines[0].length <= 68) {
            steps.push({
              stepTitle: lines[0].slice(0, -1),
              explanation: lines.slice(1).join("\n"),
            });
            pendingHeading = "";
          } else {
            steps.push({
              stepTitle: pendingHeading || `القسم ${steps.length + 1}`,
              explanation: block,
            });
            pendingHeading = "";
          }
        });
      });
    });

    const lastReplyFormatted = formatReplyTextForDocument(
      assistantReplies[assistantReplies.length - 1]?.text || ""
    );

    const syntheticResult: AskResult = {
      title,
      extractedText: "",
      steps:
        steps.length > 0
          ? steps
          : [
              {
                stepTitle: "الحل",
                explanation: lastReplyFormatted,
              },
            ],
      keyIdea: assistantReplies.find((m) => m.keyTakeaway)?.keyTakeaway || "",
      finalAnswer: lastReplyFormatted.slice(0, 420),
      quickSummary: assistantReplies
        .map((m) => m.keyTakeaway)
        .filter((k): k is string => Boolean(k)),
    };
    const canvases = buildLessonStudyCanvases(syntheticResult, subject);
    if (exportCanvasesAsPdf(canvases, title)) {
      showToast("تم حفظ الحل كملف PDF مرتب");
    }
  };

  const handleResetChat = () => {
    stopSpeaking();
    stopGenerating();
    const hasContext = Boolean(lessonContext.trim() || chatAttachment);
    setActiveSessionId(`chat-${Date.now()}`);
    setMessages([buildWelcomeMessage(hasContext)]);
    setToolMode("lesson");
    setShowHistoryDrawer(false);
    showToast("بدأت محادثة جديدة");
  };

  const handleLoadSavedSession = (session: SavedSmartChatSession) => {
    stopSpeaking();
    stopGenerating();
    setActiveSessionId(session.id);
    setMessages(session.messages);
    setShowHistoryDrawer(false);
    showToast("تم استرجاع المحادثة");
  };

  const handleDeleteSavedSession = (sessionId: string) => {
    setSavedSessions((prev) => {
      const next = prev.filter((s) => s.id !== sessionId);
      persistSavedChatSessions(next, currentUid);
      return next;
    });
  };

  const activeModeLabel =
    toolMode === "poster"
      ? "إنشاء صورة أو ملصق"
      : toolMode === "write_edit"
      ? "الكتابة أو التحرير"
      : toolMode === "web_search"
      ? "البحث في الويب"
      : lessonContext.trim() || chatAttachment
      ? "تحليل وشرح من نفس الدرس"
      : "ذكاء شامل لجميع المواد";

  const hasUserMessages = messages.some((m) => m.role === "user");
  const lastAssistantId = [...messages]
    .reverse()
    .find((m) => m.role === "assistant")?.id;

  const hasAnyLessonContext = Boolean(lessonContext.trim() || chatAttachment);
  const quickStartActions: Array<{
    label: string;
    prompt: string;
    quickCheck?: boolean;
    forceDeep?: boolean;
  }> = hasAnyLessonContext
    ? [
        {
          label: "لخّص أهم نقاط الدرس",
          prompt: "لخّص لي أهم أفكار ونقاط هذا الدرس بشكل مرتب مع جدول مقارنة إن أمكن.",
        },
        {
          label: "أهم القوانين والتعاريف",
          prompt: "استخرج لي أهم القوانين والمصطلحات والتعاريف الموجودة في هذا الدرس.",
        },
        {
          label: "توقع أسئلة الاختبار",
          prompt: "ما أبرز أسئلة الاختبار المتوقعة من هذا الدرس مع الحل والشرح؟",
          forceDeep: true,
        },
        {
          label: "اختبرني بسؤال الآن",
          prompt: "اختبر فهمي بسؤال تفاعلي من أهم جزئية في هذا الدرس.",
          quickCheck: true,
        },
      ]
    : [
        {
          label: "اشرح مسألة أو قانوناً",
          prompt: "اشرح لي كيفية حل معادلات الدرجة الثانية خطوة بخطوة مع مثال محلول.",
          forceDeep: true,
        },
        {
          label: "قارن بين مفهومين",
          prompt: "اصنع لي جدول مقارنة واضحاً بين الخلية النباتية والخلية الحيوانية.",
        },
        {
          label: "اكتب أو صحّح كوداً",
          prompt: "اشرح لي أساسيات الحلقات التكرارية (for و while) في Python مع أمثلة.",
        },
        {
          label: "اختبرني بسؤال سريع",
          prompt: "اختبر ذكائي بسؤال علمي ممتع من 4 خيارات مع التوضيح.",
          quickCheck: true,
        },
      ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="المحادثة الذكية للدرس"
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf,image/*"
        className="hidden"
        onChange={(e) => handleAttachmentPick(e.target.files)}
      />

      <div className="relative bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 w-full max-w-3xl h-[92vh] max-h-[880px] flex flex-col overflow-hidden shadow-2xl">
        {/* Top Studio Bar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#3B82F6] to-[#1D4ED8] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Sparkles className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 truncate">
                {lessonTitle ? `محادثة درس: ${lessonTitle}` : "المحادثة الذكية"}
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                {subject} · {activeModeLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isSpeaking && (
              <button
                type="button"
                onClick={stopSpeaking}
                aria-label="إيقاف الصوت"
                className="min-h-[38px] px-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <VolumeX className="w-4 h-4" />
                <span className="hidden sm:inline">إيقاف</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowHistoryDrawer((prev) => !prev)}
              title="سجل المحادثات السابقة"
              className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                showHistoryDrawer
                  ? "bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300"
                  : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
              }`}
            >
              <History className="w-4 h-4" />
              <span className="hidden md:inline">السجل</span>
            </button>
            {onSaveToSources && (
              <button
                type="button"
                onClick={() => handleSaveConversationOrReply()}
                title="حفظ المحادثة في مصادرك"
                className="min-h-[38px] px-2.5 sm:px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookmarkPlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden lg:inline">حفظ في مصادرك</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportChatPdf}
              title="تصدير المحادثة كملف PDF"
              className="min-h-[38px] px-2.5 sm:px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileDown className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span className="hidden md:inline">PDF</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="رفع PDF أو صورة للدرس"
              className="min-h-[38px] px-2.5 sm:px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Paperclip className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span className="hidden sm:inline">ملف / صورة</span>
            </button>
            <button
              type="button"
              onClick={handleResetChat}
              title="بدء محادثة جديدة"
              aria-label="محادثة جديدة"
              className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق المحادثة"
              className="min-h-[38px] min-w-[38px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sub-Header: Explanation Level Segmented Control + Deep Think Toggle + Context Source */}
        <div className="px-4 py-2 bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
              أسلوب الشرح:
            </span>
            <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800">
              {(
                [
                  { id: "simple", label: "مبسّط جداً" },
                  { id: "balanced", label: "متوازن" },
                  { id: "advanced", label: "متقدم للاختبار" },
                ] as const
              ).map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => setExplanationLevel(lvl.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    explanationLevel === lvl.id
                      ? "bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setDeepThink((prev) => !prev)}
              title="تفعيل التحليل الأعمق للمسائل والأسئلة الصعبة"
              className={`px-2.5 py-1 rounded-xl border text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                deepThink
                  ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                  : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400"
              }`}
            >
              <Brain className="w-3.5 h-3.5 shrink-0" />
              <span>تفكير عميق</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] sm:text-xs min-w-0">
            {actionToast ? (
              <span className="font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                <span>{actionToast}</span>
              </span>
            ) : lessonContext.trim() || chatAttachment ? (
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300 font-semibold min-w-0">
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[210px]">
                  {chatAttachment
                    ? `المرفق: ${chatAttachment.name}`
                    : `مرجع: ${lessonTitle || "الدرس الحالي"}`}
                </span>
                {chatAttachment && (
                  <button
                    type="button"
                    onClick={() => setChatAttachment(null)}
                    className="text-slate-500 hover:text-red-600 font-bold cursor-pointer shrink-0"
                  >
                    إزالة
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* Saved Chat History Drawer */}
        {showHistoryDrawer && (
          <div className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 px-4 py-3 max-h-56 overflow-y-auto space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                المحادثات المحفوظة ({savedSessions.length})
              </span>
              <button
                type="button"
                onClick={handleResetChat}
                className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                + محادثة جديدة
              </button>
            </div>
            {savedSessions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                لا توجد محادثات سابقة محفوظة بعد. كل محادثة تبدؤها تحفظ تلقائياً هنا.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {savedSessions.map((sess) => (
                  <div
                    key={sess.id}
                    className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                      sess.id === activeSessionId
                        ? "bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-700"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadSavedSession(sess)}
                      className="text-right min-w-0 flex-1 cursor-pointer"
                    >
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {sess.title}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {sess.subject} · {sess.updatedAt}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedSession(sess.id)}
                      aria-label="حذف المحادثة"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Chat Messages Thread */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#F8FAFC] dark:bg-slate-950">
          {/* Quick-Start Smart Study Deck on fresh open */}
          {!hasUserMessages && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {quickStartActions.map((act) => (
                <button
                  key={act.label}
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    void sendMessage(act.prompt, "lesson", false, {
                      requestQuickCheck: act.quickCheck,
                      forceDeepThink: act.forceDeep,
                    })
                  }
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 px-3 py-2.5 text-right text-xs font-bold text-slate-800 dark:text-slate-200 transition-colors cursor-pointer shadow-2xs"
                >
                  {act.label}
                </button>
              ))}
            </div>
          )}

          {messages.map((msg) => {
            const isUser = msg.role === "user";
            const isWelcome = msg.id === "welcome";
            const isLatestAssistant = msg.id === lastAssistantId;
            const thoughtOpen = Boolean(expandedThoughts[msg.id]);

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? "items-start" : "items-end"} space-y-1.5`}
              >
                <div
                  className={`rounded-2xl px-4 py-3.5 ${
                    isUser
                      ? "max-w-[85%] bg-[#2563EB] text-white text-sm leading-relaxed shadow-xs"
                      : "w-full sm:max-w-[92%] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 shadow-2xs"
                  }`}
                >
                  {!isUser && (
                    <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-extrabold text-blue-700 dark:text-blue-400 inline-flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {msg.deepThink ? "المساعد الذكي (تفكير عميق)" : "المساعد الذكي"}
                        </span>
                      </span>
                      <div className="flex items-center gap-2">
                        {msg.isStreaming && (
                          <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 inline-flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>يكتب الآن...</span>
                          </span>
                        )}
                        {msg.createdAtLabel && (
                          <span className="tabular-nums">{msg.createdAtLabel}</span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Reasoning / Thought Summary Accordion if emitted */}
                  {!isUser && msg.thoughtSummary && (
                    <div className="mb-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedThoughts((prev) => ({
                            ...prev,
                            [msg.id]: !prev[msg.id],
                          }))
                        }
                        className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Brain className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          <span>خطوات التفكير والتحليل</span>
                        </span>
                        {thoughtOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {thoughtOpen && (
                        <div className="px-3 pb-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-200/70 dark:border-slate-700 pt-2 whitespace-pre-line">
                          {msg.thoughtSummary}
                        </div>
                      )}
                    </div>
                  )}

                  {isUser ? (
                    editingMsgId === msg.id ? (
                      <div className="space-y-2 min-w-[220px]">
                        <textarea
                          rows={2}
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          className="w-full rounded-xl bg-white/95 text-slate-900 px-2.5 py-1.5 text-xs sm:text-sm focus:outline-none"
                        />
                        <div className="flex items-center gap-1.5 justify-end">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-xs font-bold cursor-pointer"
                          >
                            إلغاء
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditedMessage(msg.id)}
                            className="px-2.5 py-1 rounded-lg bg-white text-blue-700 hover:bg-blue-50 text-xs font-extrabold cursor-pointer"
                          >
                            تحديث وإرسال
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="whitespace-pre-line">{msg.text}</div>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingText(msg.text);
                            }}
                            className="text-[10px] font-bold text-blue-100/90 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>تعديل</span>
                          </button>
                        </div>
                      </div>
                    )
                  ) : msg.isStreaming && !msg.text ? (
                    <div className="py-2 flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      <span>
                        {msg.deepThink
                          ? "يفكر بعمق ويحلل السؤال بدقة..."
                          : toolMode === "web_search"
                          ? "جاري البحث والتحقق من الويب..."
                          : "جاري التفكير وتنسيق الإجابة..."}
                      </span>
                    </div>
                  ) : (
                    <FormattedChatText text={msg.text} />
                  )}

                  {/* Key Takeaway Box (only if not already shown inside blockquote) */}
                  {!isUser &&
                    !msg.isStreaming &&
                    msg.keyTakeaway &&
                    !msg.text.includes(msg.keyTakeaway) && (
                      <div className="mt-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 px-3 py-2 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2">
                        <Lightbulb className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-extrabold">الخلاصة السريعة: </span>
                          <span>{msg.keyTakeaway}</span>
                        </div>
                      </div>
                    )}

                  {/* Interactive Mini-Quiz inside Chat */}
                  {!isUser && msg.quickCheck && (
                    <InlineQuickCheckCard
                      quickCheck={msg.quickCheck}
                      onCorrect={() => onRewardXp?.(15, false)}
                    />
                  )}

                  {/* Generated Poster / Illustration Image */}
                  {msg.imageDataUrl && (
                    <div className="mt-3 space-y-2.5">
                      <img
                        src={msg.imageDataUrl}
                        alt="ملصق توضيحي للدرس"
                        className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            downloadDataUrl(
                              msg.imageDataUrl!,
                              lessonTitle || "ملصق_الدرس"
                            )
                          }
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>حفظ كصورة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            sharePosterDataUrl(
                              msg.imageDataUrl!,
                              lessonTitle || "ملصق تعليمي"
                            )
                          }
                          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-slate-800 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5 text-blue-600" />
                          <span>مشاركة</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Web Search Grounding Sources */}
                  {msg.sources && msg.sources.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        مصادر البحث من الويب:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.sources
                          .filter((s) => isSafeExternalUrl(s.url))
                          .slice(0, 4)
                          .map((src, idx) => (
                            <a
                              key={`${src.url}-${idx}`}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:underline max-w-[240px] truncate"
                            >
                              <Globe className="w-3 h-3 shrink-0" />
                              <span className="truncate">{src.title || src.url}</span>
                            </a>
                          ))}
                      </div>
                    </div>
                  )}

                  {/* Per-Message Smart Action Strip */}
                  {!isUser && !isWelcome && !msg.isStreaming && msg.text && (
                    <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyMessage(msg)}
                        className="min-h-[30px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {copiedMessageId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>تم النسخ</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>نسخ</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => speakArabicText(msg.text)}
                        className="min-h-[30px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Volume2 className="w-3 h-3" />
                        <span>استماع</span>
                      </button>

                      {isLatestAssistant && (
                        <button
                          type="button"
                          disabled={loading}
                          onClick={handleRegenerateLatest}
                          className="min-h-[30px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>إعادة صياغة أذكى</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={loading}
                        onClick={() =>
                          void sendMessage(
                            "بسّط لي هذه النقطة الأخيرة بأسلوب أسهل جداً مع مثال بسيط.",
                            "lesson",
                            false,
                            { overrideLevel: "simple" }
                          )
                        }
                        className="min-h-[30px] px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 text-[11px] font-bold text-blue-700 dark:text-blue-300 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        بسّطه أكثر
                      </button>

                      <button
                        type="button"
                        disabled={loading}
                        onClick={() =>
                          void sendMessage(
                            "تعمّق في هذه النقطة وأعطني مثالاً اختبارياً متقدماً عليها.",
                            "lesson",
                            false,
                            { overrideLevel: "advanced", forceDeepThink: true }
                          )
                        }
                        className="min-h-[30px] px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        تعمّق + مثال
                      </button>

                      <button
                        type="button"
                        disabled={loading}
                        onClick={() =>
                          void sendMessage(
                            "اختبر فهمي في هذه النقطة بسؤال تفاعلي سريع.",
                            "lesson",
                            false,
                            { requestQuickCheck: true }
                          )
                        }
                        className="min-h-[30px] px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-[11px] font-bold text-amber-800 dark:text-amber-300 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        اختبرني فيه
                      </button>

                      {onSaveToSources && (
                        <button
                          type="button"
                          onClick={() => handleSaveConversationOrReply(msg)}
                          className="min-h-[30px] px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <BookmarkPlus className="w-3 h-3" />
                          <span>حفظ</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Clickable Smart Follow-Up Suggestions under Latest Assistant Message */}
                {!isUser &&
                  isLatestAssistant &&
                  !msg.isStreaming &&
                  !loading &&
                  msg.followUps &&
                  msg.followUps.length > 0 && (
                    <div className="w-full sm:max-w-[92%] flex flex-wrap gap-1.5 pt-1">
                      {msg.followUps.map((qText, fIdx) => (
                        <button
                          key={fIdx}
                          type="button"
                          onClick={() => void sendMessage(qText, toolMode)}
                          className="min-h-[34px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-200/80 dark:border-blue-800/70 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-xs font-bold text-blue-700 dark:text-blue-300 transition-colors cursor-pointer text-right"
                        >
                          {qText}
                        </button>
                      ))}
                    </div>
                  )}
              </div>
            );
          })}

          <div ref={messagesEndRef} />
        </div>

        {/* Bottom ChatGPT-style Area: 3 Visible Options above the Composer + RTL Input Bar */}
        <div className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
          {voiceStatus && (
            <div className="rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-3 py-1.5 text-xs font-bold text-blue-700 dark:text-blue-300 flex items-center justify-between">
              <span>{voiceStatus}</span>
              <span className="text-[11px] font-extrabold">جاري الاستماع</span>
            </div>
          )}

          {/* Compact single-line indicator only when a special tool mode is active */}
          {toolMode !== "lesson" && !showPlusOptions && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-blue-50/90 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/70 px-3 py-1.5 text-xs font-bold text-blue-800 dark:text-blue-200">
              <span>الوضع الحالي: {activeModeLabel}</span>
              <button
                type="button"
                onClick={() => setToolMode("lesson")}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>إلغاء</span>
              </button>
            </div>
          )}

          {/* Compact Single-Row Tool Strip (hidden by default; opened via + button) */}
          {showPlusOptions && (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 p-1.5 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => selectToolOption("poster")}
                className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  toolMode === "poster"
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-blue-300"
                }`}
              >
                <ImageIcon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    toolMode === "poster"
                      ? "text-white"
                      : "text-purple-600 dark:text-purple-400"
                  }`}
                />
                <span>ملصق</span>
              </button>

              <button
                type="button"
                onClick={() => selectToolOption("write_edit")}
                className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  toolMode === "write_edit"
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-blue-300"
                }`}
              >
                <PenLine
                  className={`w-3.5 h-3.5 shrink-0 ${
                    toolMode === "write_edit"
                      ? "text-white"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                />
                <span>كتابة</span>
              </button>

              <button
                type="button"
                onClick={() => selectToolOption("web_search")}
                className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  toolMode === "web_search"
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-blue-300"
                }`}
              >
                <Globe
                  className={`w-3.5 h-3.5 shrink-0 ${
                    toolMode === "web_search"
                      ? "text-white"
                      : "text-blue-600 dark:text-blue-400"
                  }`}
                />
                <span>بحث ويب</span>
              </button>
            </div>
          )}

          {/* ChatGPT Input Bar (RTL: + on Right | "اسأل..." Center | Mic + Blue Voice Left) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-1.5 shadow-inner"
          >
            {/* + Button on the Right in RTL */}
            <button
              type="button"
              onClick={() => setShowPlusOptions((prev) => !prev)}
              aria-label="خيارات المساعد"
              aria-expanded={showPlusOptions}
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform cursor-pointer ${
                showPlusOptions
                  ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rotate-45"
                  : "bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-200"
              }`}
            >
              <Plus className="w-5 h-5" />
            </button>

            {/* Input Field: "اسأل..." */}
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="اسأل..."
              className="flex-1 min-w-0 bg-transparent px-2 py-2 text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
            />

            {/* Stop Generation or Send Button */}
            {loading ? (
              <button
                type="button"
                onClick={stopGenerating}
                aria-label="إيقاف التوليد"
                title="إيقاف الإجابة"
                className="w-9 h-9 rounded-full bg-red-600 text-white flex items-center justify-center shrink-0 hover:bg-red-700 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              input.trim() && (
                <button
                  type="submit"
                  aria-label="إرسال"
                  className="w-9 h-9 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 flex items-center justify-center shrink-0 hover:opacity-90 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              )
            )}

            {/* Mic Button for Dictation */}
            <button
              type="button"
              onClick={toggleMicDictation}
              aria-label="إملاء صوتي"
              title="إملاء صوتي"
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                isDictating
                  ? "bg-red-500 text-white"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700"
              }`}
            >
              {isDictating ? (
                <MicOff className="w-5 h-5" />
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </button>

            {/* Blue Voice Conversation Button */}
            <button
              type="button"
              onClick={toggleVoiceConversation}
              aria-label="محادثة صوتية"
              title="محادثة صوتية مباشرة"
              className={`w-10 h-10 rounded-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shrink-0 shadow-sm transition-all cursor-pointer ${
                isVoiceChatActive ? "ring-4 ring-blue-300 dark:ring-blue-800" : ""
              }`}
            >
              <AudioLines className="w-5 h-5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
