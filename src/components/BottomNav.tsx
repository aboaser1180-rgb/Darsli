import { BarChart2, BookOpen, HelpCircle, Home, User } from "lucide-react";
import type { PageId } from "../types";

interface BottomNavProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
}

export function BottomNav({ activePage, onNavigate }: BottomNavProps) {
  const items: Array<{ id: PageId; label: string; icon: typeof Home }> = [
    { id: "sources", label: "مصادرك", icon: BookOpen },
    { id: "ask", label: "اكتب سؤالك", icon: HelpCircle },
    { id: "home", label: "الرئيسية", icon: Home },
    { id: "journey", label: "تقاريري", icon: BarChart2 },
    { id: "account", label: "حسابي", icon: User },
  ];

  return (
    <nav
      aria-label="شريط التنقل السفلي"
      className="fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-white/80 dark:border-slate-800 rounded-t-[30px] shadow-[0_-10px_34px_rgba(37,99,235,0.1)] dark:shadow-none transition-colors"
    >
      <div className="max-w-2xl mx-auto grid grid-cols-5 items-center h-[68px] px-2">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-2xl transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                isActive
                  ? "text-[#1D4ED8] dark:text-blue-400"
                  : "text-[#475569] dark:text-slate-400 hover:text-[#0B2265] dark:hover:text-slate-100"
              }`}
            >
              {isActive ? (
                <span className="-mt-7 w-14 h-14 rounded-full bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] text-white flex items-center justify-center shadow-[0_8px_22px_rgba(29,78,216,0.38)] ring-[5px] ring-[#F4F7FF] dark:ring-slate-950 transition-transform">
                  <Icon className="w-6 h-6 stroke-[2.3]" />
                </span>
              ) : (
                <Icon className="w-5 h-5 stroke-[1.9]" />
              )}
              <span
                className={`text-[10px] sm:text-[11px] leading-none ${
                  isActive
                    ? "font-extrabold text-[#1D4ED8] dark:text-blue-300"
                    : "font-bold"
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
