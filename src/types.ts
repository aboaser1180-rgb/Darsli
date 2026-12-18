export type PageId = "home" | "ask" | "sources" | "journey" | "account" | "admin";

export interface PlatformConfig {
  announcement: string;
  maintenanceMode: boolean;
  xpMultiplier: number;
  enableExamSolver: boolean;
  enableDiscoverGames: boolean;
}

export interface AdminActivityLog {
  id: string;
  timestamp: string;
  endpoint: "ask" | "solve-exam" | "tutor" | "quiz" | "admin";
  subject: string;
  summary: string;
  status: "success" | "error";
}

export interface ManagedUser {
  id: string;
  uid?: string;
  name: string;
  grade: string;
  favoriteSubject: string;
  xp: number;
  weeklySolved: number;
  loginCount: number;
  role?: "student" | "admin";
  banned: boolean;
  banReason: string;
  lastSeenAt: string;
  createdAt: string;
}

export interface PlatformMetrics {
  totalLogins: number;
  totalUsers: number;
}

export interface LoginLogItem {
  id: string;
  uid: string;
  userName: string;
  createdAt: string;
}

export type AskMode = "solve" | "summarize" | "translate" | "check";

export type AnswerStyle =
  | "شرح الحل خطوة بخطوة"
  | "إجابة مختصرة ومركزة"
  | "شرح مع أمثلة تطبيقية";

export type FileCategory = "واجب" | "ملخص" | "اختبار";

export type FontOption = "ibm" | "cairo" | "tajawal" | "amiri" | "code";

export type PageStyleOption = "plain" | "lined" | "grid" | "academic";

export type FileBackgroundPreset =
  | "white"
  | "ice"
  | "warm"
  | "mint"
  | "lavender"
  | "dots"
  | "gradient"
  | "custom_color"
  | "custom_image";

export interface FileBackgroundConfig {
  preset: FileBackgroundPreset;
  customColor: string;
  imageDataUrl?: string;
  imageOpacity: number; // 0.08 to 0.45
}

export interface FileCustomization {
  fontFamily: FontOption;
  headingColor: string;
  fontSize: number; // px e.g. 14, 16, 18
  hasCover: boolean;
  pageStyle: PageStyleOption;
  lineNumbers: boolean;
  note: string;
}

export interface SavedFile {
  id: string;
  title: string;
  subject: string;
  category: FileCategory;
  status: "تم الحفظ" | "قيد المراجعة";
  editCount: number;
  sizeKb: number;
  updatedAt: string;
  content: string;
  customization: FileCustomization;
}

export interface AskResultStep {
  stepTitle: string;
  explanation: string;
}

export interface PredictedExamQuestion {
  question: string;
  questionType: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
}

export interface AskResult {
  title: string;
  extractedText: string;
  steps: AskResultStep[];
  finalAnswer: string;
  keyIdea: string;
  quickSummary?: string[];
  predictedQuestions?: PredictedExamQuestion[];
}

export interface HomeworkCheckStep {
  stepLabel: string;
  studentWork: string;
  status: "correct" | "needs_fix" | "missing";
  feedback: string;
  correction: string;
}

export interface HomeworkCheckResult {
  title: string;
  overallScore: number;
  isFullyCorrect: boolean;
  extractedProblem: string;
  stepsFeedback: HomeworkCheckStep[];
  summaryTip: string;
}

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  hint?: string;
}

export interface MindMapBranch {
  title: string;
  color: "blue" | "emerald" | "amber" | "violet" | "rose";
  subtopics: string[];
}

export interface MindMapResult {
  centralTopic: string;
  subtitle: string;
  branches: MindMapBranch[];
  takeaway: string;
}

export type LessonChatToolMode = "lesson" | "poster" | "write_edit" | "web_search";

export type LessonExplanationLevel = "simple" | "balanced" | "advanced";

export interface LessonChatSource {
  url: string;
  title?: string;
}

export interface LessonChatQuickCheck {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface LessonPosterPayload {
  title: string;
  subtitle: string;
  themeColor: "blue" | "emerald" | "amber" | "violet";
  svgDiagram: string;
  sections: Array<{
    heading: string;
    points: string[];
  }>;
  highlightTip: string;
}

export interface LessonChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  toolMode?: LessonChatToolMode;
  imageDataUrl?: string;
  sources?: LessonChatSource[];
  keyTakeaway?: string;
  followUps?: string[];
  quickCheck?: LessonChatQuickCheck;
  thoughtSummary?: string;
  isStreaming?: boolean;
  deepThink?: boolean;
  createdAtLabel?: string;
}

export interface SavedSmartChatSession {
  id: string;
  title: string;
  subject: string;
  updatedAt: string;
  messages: LessonChatMessage[];
}

export interface ExamSolutionItem {
  questionLabel: string;
  steps: string;
  correctAnswer: string;
}

export interface ExamResult {
  examTitle: string;
  extractedQuestions: string;
  solutions: ExamSolutionItem[];
  examTip: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topicTag?: string;
}

export interface FriendChallenge {
  id: string;
  creatorUid: string;
  creatorName: string;
  title: string;
  subject: string;
  questions: QuizQuestion[];
  createdAt: string;
}

export interface ChallengeAttempt {
  id: string;
  uid: string;
  challengeId: string;
  playerName: string;
  score: number;
  total: number;
  createdAt: string;
  updatedAt: string;
}

export interface StudyPlanTask {
  id: string;
  subject: string;
  topic: string;
  durationMinutes: number;
  linkedFileId?: string;
  linkedFileTitle?: string;
}

export interface StudyPlanDay {
  dayIndex: number;
  dayLabel: string;
  dateIso: string;
  focusSummary: string;
  tasks: StudyPlanTask[];
}

export interface StudyPlanDoc {
  id: string;
  ownerId: string;
  title: string;
  examDate: string;
  days: StudyPlanDay[];
  completedTaskIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressText: string;
}

export interface JourneyStage {
  level: number;
  title: string;
  subtitle: string;
  xpRequired: number;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  xp: number;
  isCurrentUser?: boolean;
}

export interface StudentProfile {
  name: string;
  grade: string;
  favoriteSubject: string;
  streakDays: number;
  xp: number;
  weeklySolved: number;
  weeklyTarget: number;
  weeklyChallengeClaimed: boolean;
  loginCount?: number;
}
