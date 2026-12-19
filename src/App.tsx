import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { Ban, Loader2, LogOut, Shield } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccountPage } from "./components/AccountPage";
import { AdminPage } from "./components/AdminPage";
import { AskPage } from "./components/AskPage";
import { BottomNav } from "./components/BottomNav";
import { HomePage } from "./components/HomePage";
import { JourneyPage } from "./components/JourneyPage";
import { SourcesPage } from "./components/SourcesPage";
import { ShareSiteModal } from "./components/ShareSiteModal";
import { FriendChallengeModal } from "./components/StudyToolsModals";
import { TopBar } from "./components/TopBar";
import {
  INITIAL_ACHIEVEMENTS,
  INITIAL_SAVED_FILES,
  INITIAL_STUDENT,
} from "./data/initialData";
import { auth, googleProvider } from "./firebase";
import {
  createUserFileInFirestore,
  deleteUserFileInFirestore,
  fetchAppConfigFromFirestore,
  fetchLeaderboardFromFirestore,
  fetchUserFilesFromFirestore,
  syncSignedInUserSession,
  updateUserFileInFirestore,
  updateUserProfileInFirestore,
  updateUserProgressInFirestore,
} from "./services/firestoreService";
import type {
  Achievement,
  FileCategory,
  LeaderboardEntry,
  PageId,
  PlatformConfig,
  SavedFile,
  StudentProfile,
} from "./types";

const THEME_STORAGE_KEY = "darsli_dark_mode_v1";
const LEGACY_GUEST_STUDENT_KEY = "darsli_guest_student_v1";
const LEGACY_GUEST_FILES_KEY = "darsli_guest_files_v1";
const GUEST_STUDENT_KEY = "darsli_guest_student_v2";
const GUEST_FILES_KEY = "darsli_guest_files_v2";

function isUntouchedLegacySeedProfile(parsed: Record<string, unknown>): boolean {
  return (
    parsed.name === "طالب درسلي" &&
    parsed.xp === 2450 &&
    parsed.weeklySolved === 6 &&
    parsed.streakDays === 6
  );
}

function isUntouchedLegacySeedFile(item: unknown): boolean {
  if (!item || typeof item !== "object") return true;
  const f = item as Partial<SavedFile>;
  if (f.id === "file-cpp-homework" && f.editCount === 15) return true;
  if (f.id === "file-math-summary" && f.editCount === 4) return true;
  return false;
}

function loadGuestStudent(): StudentProfile {
  try {
    const raw = localStorage.getItem(GUEST_STUDENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return { ...INITIAL_STUDENT, ...parsed };
      }
    }
    const legacyRaw = localStorage.getItem(LEGACY_GUEST_STUDENT_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw);
      if (parsed && typeof parsed === "object" && !isUntouchedLegacySeedProfile(parsed)) {
        const migrated = { ...INITIAL_STUDENT, ...parsed };
        localStorage.setItem(GUEST_STUDENT_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
    return INITIAL_STUDENT;
  } catch {
    return INITIAL_STUDENT;
  }
}

function saveGuestStudent(profile: StudentProfile) {
  try {
    localStorage.setItem(GUEST_STUDENT_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

function loadGuestFiles(): SavedFile[] {
  try {
    const raw = localStorage.getItem(GUEST_FILES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
    const legacyRaw = localStorage.getItem(LEGACY_GUEST_FILES_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw);
      if (Array.isArray(parsed)) {
        const realUserFiles = parsed.filter((item) => !isUntouchedLegacySeedFile(item));
        localStorage.setItem(GUEST_FILES_KEY, JSON.stringify(realUserFiles));
        return realUserFiles;
      }
    }
    return INITIAL_SAVED_FILES;
  } catch {
    return [];
  }
}

function saveGuestFiles(files: SavedFile[]) {
  try {
    localStorage.setItem(GUEST_FILES_KEY, JSON.stringify(files));
  } catch {
    // Ignore storage quota errors
  }
}

function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code)
      : "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    return "تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.";
  }
  if (code === "auth/popup-blocked") {
    return "المتصفح منع النافذة المنبثقة. اسمح بالنوافذ المنبثقة وحاول مرة أخرى.";
  }
  if (code === "auth/network-request-failed") {
    return "تعذر الاتصال بالإنترنت. تحقق من الشبكة وحاول مجدداً.";
  }
  return "تعذر تسجيل الدخول بحساب Google. حاول مرة أخرى.";
}

export default function App() {
  const [activePage, setActivePage] = useState<PageId>(() =>
    window.location.hash === "#admin" ? "admin" : "home"
  );
  const [pendingQuestion, setPendingQuestion] = useState<string>("");
  const [selectedSourceFileId, setSelectedSourceFileId] = useState<string | null>(null);
  const [deepLinkChallengeId, setDeepLinkChallengeId] = useState<string | null>(() => {
    try {
      const id = new URLSearchParams(window.location.search).get("challenge");
      return id && /^[a-zA-Z0-9_-]+$/.test(id) ? id : null;
    } catch {
      return null;
    }
  });
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<"student" | "admin">("student");
  const [authReady, setAuthReady] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const isAdminActive = Boolean(adminToken) || userRole === "admin";

  const countingUidRef = useRef<string | null>(null);

  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>({
    announcement: "",
    maintenanceMode: false,
    xpMultiplier: 1,
    enableExamSolver: true,
    enableDiscoverGames: true,
  });

  const [accessState, setAccessState] = useState<{
    banned: boolean;
    banReason: string;
  }>({ banned: false, banReason: "" });

  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === "dark";
    } catch {
      return false;
    }
  });

  const [student, setStudent] = useState<StudentProfile>(() => loadGuestStudent());
  const [savedFiles, setSavedFiles] = useState<SavedFile[]>(() => loadGuestFiles());

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? "dark" : "light");
    } catch {
      // Ignore storage quota errors
    }
  }, [isDark]);

  useEffect(() => {
    const syncHash = () => {
      if (window.location.hash === "#admin") {
        setActivePage("admin");
      }
    };
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  useEffect(() => {
    fetchAppConfigFromFirestore()
      .then((cfg) => {
        if (cfg) {
          setPlatformConfig(cfg);
          return null;
        }
        return fetch("/api/config").then((res) => (res.ok ? res.json() : null));
      })
      .then((serverCfg: PlatformConfig | null) => {
        if (serverCfg) setPlatformConfig(serverCfg);
      })
      .catch(() => {});
  }, []);

  const hydrateUserSession = useCallback(async (user: User, forceCount = false) => {
    const sessionKey = `darsli_login_counted_${user.uid}`;
    let alreadyCounted = false;
    try {
      alreadyCounted = sessionStorage.getItem(sessionKey) === "1";
    } catch {
      alreadyCounted = false;
    }

    const shouldCountLogin =
      (forceCount || !alreadyCounted) && countingUidRef.current !== user.uid;

    if (shouldCountLogin) {
      countingUidRef.current = user.uid;
    }

    setSyncLoading(true);
    setSyncError(null);
    try {
      const sessionData = await syncSignedInUserSession(user, shouldCountLogin);
      if (shouldCountLogin) {
        try {
          sessionStorage.setItem(sessionKey, "1");
        } catch {
          // Ignore sessionStorage errors
        }
      }

      setStudent(sessionData.profile);
      setUserRole(sessionData.role);
      setAccessState({
        banned: sessionData.banned,
        banReason: sessionData.banReason,
      });

      if (!sessionData.banned || sessionData.role === "admin") {
        const [files, lb, cfg] = await Promise.all([
          fetchUserFilesFromFirestore(user.uid),
          fetchLeaderboardFromFirestore(),
          fetchAppConfigFromFirestore().catch(() => null),
        ]);
        setSavedFiles(files);
        setLeaderboardEntries(lb);
        if (cfg) setPlatformConfig(cfg);
      } else {
        setSavedFiles([]);
      }
    } catch {
      setSyncError("تعذر مزامنة بيانات حسابك مع السحابة. تأكد من الاتصال وحاول مجدداً.");
    } finally {
      countingUidRef.current = null;
      setSyncLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await hydrateUserSession(user, false);
      } else {
        setStudent(loadGuestStudent());
        setUserRole("student");
        setSavedFiles(loadGuestFiles());
        setLeaderboardEntries([]);
        setAccessState({ banned: false, banReason: "" });
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, [hydrateUserSession]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        try {
          sessionStorage.removeItem(`darsli_login_counted_${result.user.uid}`);
        } catch {
          // Ignore storage errors
        }
      }
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    if (firebaseUser) {
      try {
        sessionStorage.removeItem(`darsli_login_counted_${firebaseUser.uid}`);
      } catch {
        // Ignore storage errors
      }
    }
    await signOut(auth);
    setAdminToken(null);
    setPendingQuestion("");
    setSelectedSourceFileId(null);
    setSyncError(null);
    setAuthError(null);
  };

  const achievements: Achievement[] = INITIAL_ACHIEVEMENTS.map((ach) => {
    if (ach.id === "ach-star") {
      const count = Math.max(0, student.weeklySolved);
      const unlocked = count >= 5;
      return {
        ...ach,
        unlocked,
        progressText: unlocked ? "مفتوح · 5/5 أسئلة" : `${count}/5 أسئلة`,
      };
    }
    if (ach.id === "ach-math") {
      const count = savedFiles.length;
      const unlocked = count >= 3;
      return {
        ...ach,
        unlocked,
        progressText: unlocked ? "مفتوح · 3/3 ملفات" : `${count}/3 ملفات`,
      };
    }
    if (ach.id === "ach-streak") {
      const count = Math.max(0, student.streakDays);
      const unlocked = count >= 7;
      return {
        ...ach,
        unlocked,
        progressText: unlocked ? "مفتوح · 7/7 أيام" : `${count}/7 أيام`,
      };
    }
    return ach;
  });

  const handleNavigate = (page: PageId) => {
    setActivePage(page);
    if (page === "admin") {
      if (window.location.hash !== "#admin") {
        window.history.replaceState(null, "", "#admin");
      }
    } else if (window.location.hash === "#admin") {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleUpdateStudent = useCallback(
    (patch: Partial<StudentProfile>) => {
      setStudent((prev) => {
        const next = { ...prev, ...patch };
        if (!firebaseUser) {
          saveGuestStudent(next);
        }
        return next;
      });
      if (firebaseUser) {
        updateUserProfileInFirestore(firebaseUser.uid, patch)
          .then(() => fetchLeaderboardFromFirestore())
          .then((lb) => setLeaderboardEntries(lb))
          .catch(() => {});
      }
    },
    [firebaseUser]
  );

  const handleConfigUpdated = useCallback((cfg: PlatformConfig) => {
    setPlatformConfig(cfg);
  }, []);

  const handleStartQuestion = (questionText: string) => {
    setPendingQuestion(questionText);
    handleNavigate("ask");
  };

  const handleSaveToSources = ({
    title,
    subject,
    category,
    content,
  }: {
    title: string;
    subject: string;
    category: FileCategory;
    content: string;
  }) => {
    const sizeKb = Math.max(8, Math.round((new Blob([content]).size / 1024) * 10 + 14));
    const newFile: SavedFile = {
      id: `file_${Date.now()}`,
      title,
      subject,
      category,
      status: "تم الحفظ",
      editCount: 1,
      sizeKb,
      updatedAt: "الآن",
      content,
      customization: {
        fontFamily: "ibm",
        headingColor: category === "اختبار" ? "#059669" : "#0F5472",
        fontSize: 16,
        hasCover: true,
        pageStyle: "plain",
        lineNumbers: false,
        note: "",
      },
    };
    setSavedFiles((prev) => {
      const next = [newFile, ...prev];
      if (!firebaseUser) saveGuestFiles(next);
      return next;
    });
    if (firebaseUser) {
      createUserFileInFirestore(firebaseUser.uid, newFile).catch(() => {});
    }
  };

  const handleUpdateFile = (updated: SavedFile) => {
    setSavedFiles((prev) => {
      const next = prev.map((f) => (f.id === updated.id ? updated : f));
      if (!firebaseUser) saveGuestFiles(next);
      return next;
    });
    if (firebaseUser) {
      updateUserFileInFirestore(firebaseUser.uid, updated).catch(() => {});
    }
  };

  const handleDeleteFile = (id: string) => {
    setSavedFiles((prev) => {
      const next = prev.filter((f) => f.id !== id);
      if (!firebaseUser) saveGuestFiles(next);
      return next;
    });
    if (firebaseUser) {
      deleteUserFileInFirestore(firebaseUser.uid, id).catch(() => {});
    }
  };

  const handleRewardXp = (points: number, countAsSolved = false) => {
    const earned = Math.round(points * (platformConfig.xpMultiplier || 1));
    setStudent((prev) => {
      const nextXp = prev.xp + earned;
      const nextWeeklySolved = countAsSolved ? prev.weeklySolved + 1 : prev.weeklySolved;
      const nextProfile: StudentProfile = {
        ...prev,
        xp: nextXp,
        weeklySolved: nextWeeklySolved,
      };
      if (firebaseUser) {
        updateUserProgressInFirestore(
          firebaseUser.uid,
          nextXp,
          nextWeeklySolved,
          prev.weeklyChallengeClaimed,
          prev.streakDays,
          prev.name
        )
          .then(() => fetchLeaderboardFromFirestore())
          .then((lb) => setLeaderboardEntries(lb))
          .catch(() => {});
      } else {
        saveGuestStudent(nextProfile);
      }
      return nextProfile;
    });
  };

  const handleClaimWeeklyReward = () => {
    setStudent((prev) => {
      if (prev.weeklyChallengeClaimed || prev.weeklySolved < prev.weeklyTarget) {
        return prev;
      }
      const nextXp = prev.xp + 200;
      const nextProfile: StudentProfile = {
        ...prev,
        xp: nextXp,
        weeklyChallengeClaimed: true,
      };
      if (firebaseUser) {
        updateUserProgressInFirestore(
          firebaseUser.uid,
          nextXp,
          prev.weeklySolved,
          true,
          prev.streakDays,
          prev.name
        )
          .then(() => fetchLeaderboardFromFirestore())
          .then((lb) => setLeaderboardEntries(lb))
          .catch(() => {});
      } else {
        saveGuestStudent(nextProfile);
      }
      return nextProfile;
    });
  };

  const handleRefreshCloud = () => {
    if (firebaseUser) {
      void hydrateUserSession(firebaseUser, false);
    }
  };

  const handleRefreshLeaderboard = useCallback(async () => {
    if (!firebaseUser) {
      setLeaderboardEntries([]);
      return;
    }
    setLeaderboardLoading(true);
    try {
      const lb = await fetchLeaderboardFromFirestore();
      setLeaderboardEntries(lb);
    } catch {
      // Keep existing leaderboard rows if refresh fails transiently
    } finally {
      setLeaderboardLoading(false);
    }
  }, [firebaseUser]);

  // Auth Readiness Gate
  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F7FF] dark:bg-slate-950 text-slate-800 dark:text-slate-100 p-6">
        <div className="flex flex-col items-center gap-4">
          <span className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#3B82F6] to-[#1D4ED8] text-white flex items-center justify-center shadow-lg shadow-blue-500/25">
            <Loader2 className="w-7 h-7 animate-spin" />
          </span>
          <p className="text-sm sm:text-base font-bold text-slate-600 dark:text-slate-300">
            جاري تحميل درسلي...
          </p>
        </div>
      </div>
    );
  }

  const activeDisplayName = firebaseUser
    ? student.name
    : adminToken
    ? "المدير"
    : student.name || "زائر";

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7FF] dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
      <TopBar
        activePage={activePage}
        onNavigate={handleNavigate}
        xp={student.xp}
        studentName={activeDisplayName}
        isDark={isDark}
        isAdmin={isAdminActive}
        onToggleDark={() => setIsDark((d) => !d)}
        onShareSite={() => setShareModalOpen(true)}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-24">
        {syncError && activePage !== "admin" && (
          <div
            role="alert"
            className="mb-4 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3"
          >
            <span>{syncError}</span>
            <button
              type="button"
              onClick={handleRefreshCloud}
              className="font-bold underline cursor-pointer shrink-0"
            >
              إعادة المحاولة
            </button>
          </div>
        )}

        {activePage !== "admin" && accessState.banned && !isAdminActive ? (
          <div className="max-w-lg mx-auto pt-6 sm:pt-12">
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/70 shadow-lg p-6 sm:p-8 text-center space-y-5">
              <span className="w-16 h-16 mx-auto rounded-2xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center">
                <Ban className="w-8 h-8" />
              </span>
              <div className="space-y-2">
                <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                  تم حظر حسابك
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {accessState.banReason
                    ? `السبب: ${accessState.banReason}`
                    : "تم تعليق وصول هذا الحساب من قبل إدارة المنصة."}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => handleNavigate("admin")}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Shield className="w-4 h-4" />
                  <span>دخول لوحة المدير</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>تسجيل الخروج</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {activePage === "home" && (
              <HomePage
                student={student}
                savedCount={savedFiles.length}
                announcement={platformConfig.announcement}
                maintenanceMode={platformConfig.maintenanceMode}
                isAdmin={isAdminActive}
                onNavigate={handleNavigate}
                onStartQuestion={handleStartQuestion}
                onShareSite={() => setShareModalOpen(true)}
              />
            )}

            {activePage === "ask" && (
              <AskPage
                initialQuestion={pendingQuestion}
                adminToken={adminToken}
                currentUid={firebaseUser?.uid}
                playerName={activeDisplayName}
                onClearInitialQuestion={() => setPendingQuestion("")}
                onSaveToSources={handleSaveToSources}
                onRewardXp={handleRewardXp}
                onNavigate={handleNavigate}
              />
            )}

            {activePage === "sources" && (
              <SourcesPage
                files={savedFiles}
                initialSelectedFileId={selectedSourceFileId}
                onClearInitialSelectedFile={() => setSelectedSourceFileId(null)}
                currentUid={firebaseUser?.uid}
                isAuthenticated={Boolean(firebaseUser)}
                playerName={activeDisplayName}
                adminToken={adminToken}
                onSaveToSources={handleSaveToSources}
                onRewardXp={handleRewardXp}
                onUpdateFile={handleUpdateFile}
                onDeleteFile={handleDeleteFile}
                onNavigate={handleNavigate}
              />
            )}

            {activePage === "journey" && (
              <JourneyPage
                student={student}
                achievements={achievements}
                leaderboardEntries={leaderboardEntries}
                leaderboardLoading={leaderboardLoading}
                savedFiles={savedFiles}
                currentUserId={firebaseUser?.uid}
                adminToken={adminToken}
                isAuthenticated={Boolean(firebaseUser)}
                authSubmitting={authSubmitting}
                onStartChallenge={() => handleNavigate("ask")}
                onClaimWeeklyReward={handleClaimWeeklyReward}
                onOpenSavedFile={(fileId) => {
                  setSelectedSourceFileId(fileId);
                  handleNavigate("sources");
                }}
                onRewardXp={handleRewardXp}
                onNavigate={handleNavigate}
                onGoogleSignIn={handleGoogleSignIn}
                onRefreshLeaderboard={handleRefreshLeaderboard}
                onShareSite={() => setShareModalOpen(true)}
              />
            )}

            {activePage === "account" && (
              <AccountPage
                student={student}
                savedFilesCount={savedFiles.length}
                isDark={isDark}
                isAuthenticated={Boolean(firebaseUser)}
                authSubmitting={authSubmitting}
                authError={authError}
                syncLoading={syncLoading}
                onToggleDark={() => setIsDark((d) => !d)}
                onUpdateStudent={handleUpdateStudent}
                onNavigate={handleNavigate}
                onRefreshCloud={handleRefreshCloud}
                onGoogleSignIn={handleGoogleSignIn}
                onSignOut={handleSignOut}
                onShareSite={() => setShareModalOpen(true)}
              />
            )}

            {activePage === "admin" && (
              <AdminPage
                adminToken={adminToken}
                onSetAdminToken={setAdminToken}
                firebaseUser={firebaseUser}
                student={student}
                onUpdateStudent={handleUpdateStudent}
                savedFiles={savedFiles}
                onDeleteFile={handleDeleteFile}
                onConfigUpdated={handleConfigUpdated}
                onUsersChanged={handleRefreshCloud}
                onNavigate={handleNavigate}
              />
            )}
          </>
        )}
      </main>

      <BottomNav activePage={activePage} onNavigate={handleNavigate} />

      {/* WhatsApp Shareable Challenge Deep Link Modal (?challenge=<id>) */}
      <FriendChallengeModal
        isOpen={Boolean(deepLinkChallengeId)}
        onClose={() => {
          setDeepLinkChallengeId(null);
          try {
            const url = new URL(window.location.href);
            url.searchParams.delete("challenge");
            window.history.replaceState(null, "", url.pathname + url.search + url.hash);
          } catch {
            // Ignore URL cleanup error
          }
        }}
        initialChallengeId={deepLinkChallengeId}
        currentUid={firebaseUser?.uid}
        playerName={activeDisplayName}
        adminToken={adminToken}
        onGoogleSignIn={handleGoogleSignIn}
        onRewardXp={handleRewardXp}
      />

      <ShareSiteModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
      />
    </div>
  );
}
