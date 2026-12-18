import { Check, Copy, Link2, MessageCircle, Send, Share2, X } from "lucide-react";
import { useEffect, useState } from "react";

interface ShareSiteModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHARE_MESSAGE =
  "جرّب منصة درسلي التعليمية — اسأل أي سؤال أو ارفع ملف PDF أو صورة واحصل على شرح مرتب وواضح خطوة بخطوة:";

function getShareUrl(): string {
  try {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}${window.location.pathname}`;
  } catch {
    return "";
  }
}

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function ShareSiteModal({ isOpen, onClose }: ShareSiteModalProps) {
  const [shareUrl, setShareUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setShareUrl(getShareUrl());
    setCopied(false);
    setFeedback(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedText = encodeURIComponent(`${SHARE_MESSAGE}\n${shareUrl}`);
  const encodedShortText = encodeURIComponent(SHARE_MESSAGE);

  const whatsappHref = `https://wa.me/?text=${encodedText}`;
  const telegramHref = `https://t.me/share/url?url=${encodedUrl}&text=${encodedShortText}`;
  const xHref = `https://x.com/intent/tweet?text=${encodedShortText}&url=${encodedUrl}`;

  const handleCopy = async () => {
    const ok = await copyTextSafely(shareUrl);
    if (ok) {
      setCopied(true);
      setFeedback("تم نسخ رابط الموقع بنجاح.");
      window.setTimeout(() => {
        setCopied(false);
        setFeedback(null);
      }, 2400);
    } else {
      setFeedback("تعذر النسخ التلقائي — يمكنك تحديد الرابط ونسخه يدوياً.");
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "درسلي — مساعدك التعليمي الذكي",
          text: SHARE_MESSAGE,
          url: shareUrl,
        });
        setFeedback("تمت مشاركة الموقع بنجاح.");
        window.setTimeout(() => setFeedback(null), 2200);
        return;
      } catch (err) {
        const name =
          typeof err === "object" && err !== null && "name" in err
            ? String((err as { name?: unknown }).name)
            : "";
        if (name === "AbortError") return;
      }
    }
    await handleCopy();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-site-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 shadow-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/70 text-[#1D4ED8] dark:text-blue-400 flex items-center justify-center shrink-0">
              <Share2 className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="share-site-title"
                className="text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate"
              >
                مشاركة الموقع
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                شارك رابط درسلي مع زملائك بسهولة
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة المشاركة"
            className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Link Preview & Copy Box */}
        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 p-2.5 flex items-center gap-2">
          <Link2 className="w-4 h-4 text-slate-400 shrink-0 mr-1" />
          <input
            type="text"
            readOnly
            dir="ltr"
            aria-label="رابط الموقع"
            value={shareUrl}
            onFocus={(e) => e.currentTarget.select()}
            className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-slate-700 dark:text-slate-200 focus:outline-none truncate"
          />
          <button
            type="button"
            onClick={() => void handleCopy()}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              copied
                ? "bg-emerald-600 text-white"
                : "bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white"
            }`}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? "تم النسخ" : "نسخ"}</span>
          </button>
        </div>

        {feedback && (
          <p
            role="status"
            className="text-xs font-bold text-emerald-700 dark:text-emerald-400 text-center"
          >
            {feedback}
          </p>
        )}

        {/* Primary Native Share Action */}
        <button
          type="button"
          onClick={() => void handleNativeShare()}
          className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-gradient-to-l from-[#2563EB] to-[#1D4ED8] hover:from-[#1D4ED8] hover:to-[#1E40AF] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 cursor-pointer transition-all"
        >
          <Share2 className="w-4 h-4" />
          <span>مشاركة عبر التطبيقات</span>
        </button>

        {/* Direct Share Links */}
        <div className="grid grid-cols-3 gap-2.5">
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[46px] px-3 py-2 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>واتساب</span>
          </a>

          <a
            href={telegramHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[46px] px-3 py-2 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 hover:bg-sky-100 dark:hover:bg-sky-950/70 text-sky-800 dark:text-sky-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Send className="w-4 h-4 shrink-0" />
            <span>تيليجرام</span>
          </a>

          <a
            href={xHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[46px] px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>إكس</span>
          </a>
        </div>
      </div>
    </div>
  );
}
