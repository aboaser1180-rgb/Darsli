import type {
  Achievement,
  JourneyStage,
  LeaderboardEntry,
  SavedFile,
  StudentProfile,
} from "../types";

export const SUBJECTS = [
  "عام",
  "الرياضيات",
  "الفيزياء",
  "الكيمياء",
  "البرمجة والحاسب",
  "اللغة العربية",
  "اللغة الإنجليزية",
  "الأحياء",
];

export const INITIAL_STUDENT: StudentProfile = {
  name: "زائر",
  grade: "الثالث الثانوي",
  favoriteSubject: "عام",
  streakDays: 0,
  xp: 0,
  weeklySolved: 0,
  weeklyTarget: 10,
  weeklyChallengeClaimed: false,
};

export const INITIAL_SAVED_FILES: SavedFile[] = [];

export const INITIAL_ACHIEVEMENTS: Achievement[] = [
  {
    id: "ach-star",
    title: "نجم الأسبوع",
    description: "أكمل 5 أسئلة أو جلسات مذاكرة هذا الأسبوع.",
    unlocked: false,
    progressText: "0/5 أسئلة",
  },
  {
    id: "ach-math",
    title: "منظّم المصادر",
    description: "احفظ 3 ملفات أو ملخصات في مكتبتك الخاصة.",
    unlocked: false,
    progressText: "0/3 ملفات",
  },
  {
    id: "ach-streak",
    title: "بطل الاستمرار",
    description: "حافظ على سلسلة دخول يومية لمدة 7 أيام متتالية.",
    unlocked: false,
    progressText: "0/7 أيام",
  },
];

export const JOURNEY_STAGES: JourneyStage[] = [
  {
    level: 1,
    title: "البداية",
    subtitle: "طرح أول سؤال وفهم الأساسيات",
    xpRequired: 200,
  },
  {
    level: 2,
    title: "المستكشف",
    subtitle: "تلخيص أول درس وحفظه في مصادرك",
    xpRequired: 600,
  },
  {
    level: 3,
    title: "المثابر",
    subtitle: "إكمال 3 اختبارات سريعة بنجاح",
    xpRequired: 1100,
  },
  {
    level: 4,
    title: "المتفوق",
    subtitle: "تجاوز 1800 نقطة XP وتنظيم ملفاتك",
    xpRequired: 1800,
  },
  {
    level: 5,
    title: "قائد التعلم",
    subtitle: "إتقان الفهم خطوة بخطوة ومساعدة زملائك",
    xpRequired: 2400,
  },
];

export const BASE_LEADERBOARD: LeaderboardEntry[] = [
  { id: "lb-sara", name: "سارة", xp: 3200 },
  { id: "lb-ahmed", name: "أحمد", xp: 2900 },
  { id: "lb-kareem", name: "كريم", xp: 2600 },
];
