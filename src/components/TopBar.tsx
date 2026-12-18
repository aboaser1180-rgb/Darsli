import { BookOpen, Menu, Moon, Share2, Shield, Sun, X } from "lucide-react";
import { useState } from "react";
import type { PageId } from "../types";

interface TopBarProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  xp: number;
  studentName: string;
  isDark: boolean;
  isAdmin?: boolean;
  onToggleDark: () => void;
  onShareSite?: () => void;
}

export function TopBar({
  activePage,
  onNavigate,
  xp,
  studentName,
  isDark,
  isAdmin = false,
  onToggleDark,
  onShareSite,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const navLinks: Array<{ id: PageId; label: string }> = [
    { id: "home", label: "الرئيسية" },
    { id: "ask", label: "اكتب سؤالك" },
    { id: "sources", label: "مصادرك" },
    { id: "journey", label: "تقاريري" },
    { id: "account", label: "حسابي" },
  ];

  const handleNav = (id: PageId) => {
    onNavigate(id);
    setMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 bg-[#F4F7FF]/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-blue-100/70 dark:border-slate-800/80 transition-colors">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand / Documents Quick Anchor matching screenshot */}
        <button
          type="button"
          onClick={() => handleNav(activePage === "home" ? "sources" : "home")}
          className="flex items-center gap-2.5 text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xl"
        >
          <span className="w-10 h-10 rounded-2xl bg-blue-100/90 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </span>
          <span className="font-display">
            {activePage === "home" ? "وثائقك" : "درسلي"}
          </span>
        </button>

        {/* Zone 2: Desktop Nav Links (all 5 pages) */}
        <nav
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
          aria-label="التنقل الرئيسي"
        >
          {navLinks.map((link) => {
            const isActive = activePage === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => handleNav(link.id)}
                className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  isActive
                    ? "text-blue-600 dark:text-blue-400 border-blue-600 font-bold"
                    : "border-transparent hover:text-slate-900 dark:hover:text-white hover:border-blue-200"
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Admin Shortcut (when active) + Dark Mode Toggle + Student Menu */}
        <div className="flex items-center gap-2 shrink-0">
          {isAdmin && activePage !== "admin" && (
            <button
              type="button"
              onClick={() => handleNav("admin")}
              className="min-h-[42px] px-3 rounded-2xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Shield className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">لوحة المدير</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={isDark ? "التبديل إلى الوضع النهاري" : "التبديل إلى الوضع الداكن"}
            title={isDark ? "الوضع النهاري" : "الوضع الداكن للدراسة الليلية"}
            className="min-h-[42px] min-w-[42px] px-3 rounded-2xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 shadow-xs hover:bg-blue-50 dark:hover:bg-slate-800 text-slate-700 dark:text-amber-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span className="hidden sm:inline text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isDark ? "نهاري" : "ليلي"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="القائمة السريعة"
            aria-expanded={menuOpen}
            className="min-h-[42px] min-w-[42px] px-3 rounded-2xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 shadow-xs hover:bg-blue-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            <span className="hidden sm:inline text-xs font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {xp} XP
            </span>
          </button>
        </div>
      </div>

      {/* Quick Navigation Popover Menu */}
      {menuOpen && (
        <div className="border-t border-blue-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-lg">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {navLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleNav(link.id)}
                  className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer ${
                    activePage === link.id
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-50"
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onShareSite && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onShareSite();
                  }}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>مشاركة الموقع</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleNav("account")}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs sm:text-sm font-bold cursor-pointer"
              >
                حسابي · {studentName}
              </button>
              <button
                type="button"
                onClick={() => handleNav("admin")}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  activePage === "admin"
                    ? "bg-slate-900 dark:bg-blue-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span>لوحة المدير</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
