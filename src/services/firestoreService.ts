import type { User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from "../firebase";
import type {
  LeaderboardEntry,
  LoginLogItem,
  ManagedUser,
  PlatformConfig,
  PlatformMetrics,
  SavedFile,
  StudentProfile,
} from "../types";

export interface AuthenticatedSessionData {
  profile: StudentProfile;
  loginCount: number;
  banned: boolean;
  banReason: string;
  role: "student" | "admin";
}

function clampStr(value: unknown, fallback: string, maxLen: number): string {
  const s = typeof value === "string" ? value.trim() : "";
  const safe = s || fallback;
  return safe.slice(0, maxLen);
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === "string") return val;
  return new Date().toISOString();
}

export async function syncSignedInUserSession(
  user: User,
  shouldCountLogin: boolean,
  overrideUsername?: string
): Promise<AuthenticatedSessionData> {
  const uid = user.uid;
  const userRef = doc(db, "users", uid);
  const safeName = clampStr(overrideUsername || user.displayName, "طالب درسلي", 60);
  const isBootstrappedAdmin =
    Boolean(user.emailVerified) && user.email === BOOTSTRAPPED_ADMIN_EMAIL;

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  let isNewUser = false;
  let finalProfile: StudentProfile;
  let finalLoginCount = 1;
  let isBanned = false;
  let banReason = "";
  let role: "student" | "admin" = isBootstrappedAdmin ? "admin" : "student";

  if (!existingSnap.exists()) {
    isNewUser = true;
    const newUserDoc = {
      uid,
      name: safeName,
      grade: "الثالث الثانوي",
      favoriteSubject: "عام",
      xp: 100,
      weeklySolved: 0,
      weeklyTarget: 10,
      weeklyChallengeClaimed: false,
      streakDays: 1,
      loginCount: 1,
      banned: false,
      banReason: "",
      role,
      createdAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(userRef, newUserDoc);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
    }

    finalProfile = {
      name: safeName,
      grade: "الثالث الثانوي",
      favoriteSubject: "عام",
      streakDays: 1,
      xp: 100,
      weeklySolved: 0,
      weeklyTarget: 10,
      weeklyChallengeClaimed: false,
      loginCount: 1,
    };
  } else {
    const data = existingSnap.data();
    isBanned = Boolean(data.banned);
    banReason = typeof data.banReason === "string" ? data.banReason : "";
    role = data.role === "admin" || isBootstrappedAdmin ? "admin" : "student";
    const currentLoginCount =
      typeof data.loginCount === "number" && Number.isFinite(data.loginCount)
        ? data.loginCount
        : 1;

    const resolvedName = clampStr(data.name || overrideUsername || user.displayName, safeName, 60);

    if (shouldCountLogin && !isBanned) {
      try {
        await updateDoc(userRef, {
          loginCount: increment(1),
          lastLoginAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          name: resolvedName,
        });
        finalLoginCount = currentLoginCount + 1;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      }
    } else {
      finalLoginCount = currentLoginCount;
    }

    finalProfile = {
      name: resolvedName,
      grade: clampStr(data.grade, "الثالث الثانوي", 40),
      favoriteSubject: clampStr(data.favoriteSubject, "عام", 40),
      streakDays: typeof data.streakDays === "number" ? data.streakDays : 1,
      xp: typeof data.xp === "number" ? data.xp : 0,
      weeklySolved: typeof data.weeklySolved === "number" ? data.weeklySolved : 0,
      weeklyTarget: typeof data.weeklyTarget === "number" ? data.weeklyTarget : 10,
      weeklyChallengeClaimed: Boolean(data.weeklyChallengeClaimed),
      loginCount: finalLoginCount,
    };
  }

  // Write non-PII leaderboard entry & real login metrics only when active & not banned
  if (!isBanned) {
    try {
      await setDoc(doc(db, "leaderboard", uid), {
        uid,
        name: finalProfile.name,
        xp: Math.max(0, Math.round(finalProfile.xp)),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `leaderboard/${uid}`);
    }

    if (shouldCountLogin) {
      const metricsRef = doc(db, "metrics", "platform");
      try {
        const metricsSnap = await getDoc(metricsRef);
        if (!metricsSnap.exists()) {
          await setDoc(metricsRef, {
            totalLogins: 1,
            totalUsers: 1,
            updatedAt: serverTimestamp(),
          });
        } else {
          const updatePayload: Record<string, unknown> = {
            totalLogins: increment(1),
            updatedAt: serverTimestamp(),
          };
          if (isNewUser) {
            updatePayload.totalUsers = increment(1);
          }
          await updateDoc(metricsRef, updatePayload);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, "metrics/platform");
      }

      const logId = `login_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      try {
        await setDoc(doc(db, "loginLogs", logId), {
          id: logId,
          uid,
          userName: finalProfile.name,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `loginLogs/${logId}`);
      }
    }
  }

  return {
    profile: finalProfile,
    loginCount: finalLoginCount,
    banned: isBanned,
    banReason,
    role,
  };
}

export async function updateUserProfileInFirestore(
  uid: string,
  patch: Partial<StudentProfile>
): Promise<void> {
  const userRef = doc(db, "users", uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.name === "string") {
    payload.name = clampStr(patch.name, "طالب درسلي", 60);
  }
  if (typeof patch.grade === "string") {
    payload.grade = clampStr(patch.grade, "الثالث الثانوي", 40);
  }
  if (typeof patch.favoriteSubject === "string") {
    payload.favoriteSubject = clampStr(patch.favoriteSubject, "عام", 40);
  }

  try {
    await updateDoc(userRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }

  if (typeof patch.name === "string") {
    try {
      await updateDoc(doc(db, "leaderboard", uid), {
        name: clampStr(patch.name, "طالب درسلي", 60),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Ignore if leaderboard entry does not exist yet
    }
  }
}

export async function updateUserProgressInFirestore(
  uid: string,
  nextXp: number,
  weeklySolved: number,
  weeklyChallengeClaimed: boolean,
  streakDays: number,
  displayName: string
): Promise<void> {
  const clampedXp = Math.max(0, Math.min(1000000, Math.round(nextXp)));
  const clampedWeekly = Math.max(0, Math.min(10000, Math.round(weeklySolved)));
  const clampedStreak = Math.max(0, Math.min(3650, Math.round(streakDays)));

  try {
    await updateDoc(doc(db, "users", uid), {
      xp: clampedXp,
      weeklySolved: clampedWeekly,
      weeklyChallengeClaimed: Boolean(weeklyChallengeClaimed),
      streakDays: clampedStreak,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }

  try {
    await setDoc(doc(db, "leaderboard", uid), {
      uid,
      name: clampStr(displayName, "طالب درسلي", 60),
      xp: clampedXp,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `leaderboard/${uid}`);
  }
}

export async function fetchUserFilesFromFirestore(uid: string): Promise<SavedFile[]> {
  const path = `users/${uid}/savedFiles`;
  try {
    const q = query(collection(db, path), orderBy("updatedAt", "desc"), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        title: String(data.title || "ملف محفوظ"),
        subject: String(data.subject || "عام"),
        category: (data.category || "ملخص") as SavedFile["category"],
        status: (data.status || "تم الحفظ") as SavedFile["status"],
        editCount: typeof data.editCount === "number" ? data.editCount : 1,
        sizeKb: typeof data.sizeKb === "number" ? data.sizeKb : 10,
        updatedAt: new Date(toIsoString(data.updatedAt)).toLocaleDateString("ar-SA"),
        content: String(data.content || ""),
        customization: {
          fontFamily: data.fontFamily || "ibm",
          headingColor: String(data.headingColor || "#3B82F6"),
          fontSize: typeof data.fontSize === "number" ? data.fontSize : 16,
          hasCover: Boolean(data.hasCover),
          pageStyle: data.pageStyle || "plain",
          lineNumbers: Boolean(data.lineNumbers),
          note: String(data.note || ""),
        },
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createUserFileInFirestore(
  uid: string,
  file: SavedFile
): Promise<void> {
  const safeId = clampStr(file.id.replace(/[^a-zA-Z0-9_-]/g, "_"), `file_${Date.now()}`, 128);
  const path = `users/${uid}/savedFiles/${safeId}`;
  try {
    await setDoc(doc(db, "users", uid, "savedFiles", safeId), {
      id: safeId,
      ownerId: uid,
      title: clampStr(file.title, "ملف محفوظ", 120),
      subject: clampStr(file.subject, "عام", 40),
      category: file.category,
      status: file.status,
      editCount: Math.max(1, Math.min(100000, Math.round(file.editCount))),
      sizeKb: Math.max(1, Math.min(10000, Math.round(file.sizeKb))),
      content: (file.content || "").slice(0, 50000),
      fontFamily: file.customization.fontFamily,
      headingColor: clampStr(file.customization.headingColor, "#3B82F6", 20),
      fontSize: Math.max(10, Math.min(32, Math.round(file.customization.fontSize))),
      hasCover: Boolean(file.customization.hasCover),
      pageStyle: file.customization.pageStyle,
      lineNumbers: Boolean(file.customization.lineNumbers),
      note: (file.customization.note || "").slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserFileInFirestore(
  uid: string,
  file: SavedFile
): Promise<void> {
  const safeId = clampStr(file.id.replace(/[^a-zA-Z0-9_-]/g, "_"), file.id, 128);
  const path = `users/${uid}/savedFiles/${safeId}`;
  try {
    await updateDoc(doc(db, "users", uid, "savedFiles", safeId), {
      title: clampStr(file.title, "ملف محفوظ", 120),
      subject: clampStr(file.subject, "عام", 40),
      category: file.category,
      status: file.status,
      editCount: Math.max(1, Math.min(100000, Math.round(file.editCount))),
      sizeKb: Math.max(1, Math.min(10000, Math.round(file.sizeKb))),
      content: (file.content || "").slice(0, 50000),
      fontFamily: file.customization.fontFamily,
      headingColor: clampStr(file.customization.headingColor, "#3B82F6", 20),
      fontSize: Math.max(10, Math.min(32, Math.round(file.customization.fontSize))),
      hasCover: Boolean(file.customization.hasCover),
      pageStyle: file.customization.pageStyle,
      lineNumbers: Boolean(file.customization.lineNumbers),
      note: (file.customization.note || "").slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserFileInFirestore(
  uid: string,
  fileId: string
): Promise<void> {
  const safeId = fileId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const path = `users/${uid}/savedFiles/${safeId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "savedFiles", safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchLeaderboardFromFirestore(): Promise<LeaderboardEntry[]> {
  try {
    const q = query(collection(db, "leaderboard"), orderBy("xp", "desc"), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.uid || d.id),
        name: String(data.name || "طالب"),
        xp: typeof data.xp === "number" ? data.xp : 0,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, "leaderboard");
  }
}

export async function fetchAppConfigFromFirestore(): Promise<PlatformConfig | null> {
  try {
    const snap = await getDoc(doc(db, "appConfig", "public"));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      announcement: typeof data.announcement === "string" ? data.announcement : "",
      maintenanceMode: Boolean(data.maintenanceMode),
      xpMultiplier:
        data.xpMultiplier === 1.5 || data.xpMultiplier === 2 ? data.xpMultiplier : 1,
      enableExamSolver: data.enableExamSolver !== false,
      enableDiscoverGames: data.enableDiscoverGames !== false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, "appConfig/public");
  }
}

export async function saveAppConfigToFirestore(cfg: PlatformConfig): Promise<void> {
  try {
    await setDoc(doc(db, "appConfig", "public"), {
      announcement: (cfg.announcement || "").trim().slice(0, 240),
      maintenanceMode: Boolean(cfg.maintenanceMode),
      xpMultiplier:
        cfg.xpMultiplier === 1.5 || cfg.xpMultiplier === 2 ? cfg.xpMultiplier : 1,
      enableExamSolver: Boolean(cfg.enableExamSolver),
      enableDiscoverGames: Boolean(cfg.enableDiscoverGames),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, "appConfig/public");
  }
}

export async function fetchAdminFirestoreData(): Promise<{
  users: ManagedUser[];
  metrics: PlatformMetrics;
  loginLogs: LoginLogItem[];
  config: PlatformConfig | null;
}> {
  let usersSnap;
  try {
    usersSnap = await getDocs(
      query(collection(db, "users"), orderBy("lastLoginAt", "desc"), limit(50))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, "users");
  }

  let metricsSnap;
  try {
    metricsSnap = await getDoc(doc(db, "metrics", "platform"));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, "metrics/platform");
  }

  let logsSnap;
  try {
    logsSnap = await getDocs(
      query(collection(db, "loginLogs"), orderBy("createdAt", "desc"), limit(30))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, "loginLogs");
  }

  const config = await fetchAppConfigFromFirestore();

  const users: ManagedUser[] = usersSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      uid: String(data.uid || d.id),
      name: String(data.name || "طالب"),
      grade: String(data.grade || "الثالث الثانوي"),
      favoriteSubject: String(data.favoriteSubject || "عام"),
      xp: typeof data.xp === "number" ? data.xp : 0,
      weeklySolved: typeof data.weeklySolved === "number" ? data.weeklySolved : 0,
      loginCount: typeof data.loginCount === "number" ? data.loginCount : 1,
      role: data.role === "admin" ? "admin" : "student",
      banned: Boolean(data.banned),
      banReason: String(data.banReason || ""),
      lastSeenAt: toIsoString(data.lastLoginAt),
      createdAt: toIsoString(data.createdAt),
    };
  });

  const metricsData = metricsSnap.exists() ? metricsSnap.data() : null;
  const metrics: PlatformMetrics = {
    totalLogins:
      typeof metricsData?.totalLogins === "number"
        ? metricsData.totalLogins
        : users.reduce((acc, u) => acc + u.loginCount, 0),
    totalUsers:
      typeof metricsData?.totalUsers === "number" ? metricsData.totalUsers : users.length,
  };

  const loginLogs: LoginLogItem[] = logsSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: String(data.id || d.id),
      uid: String(data.uid || ""),
      userName: String(data.userName || "مستخدم"),
      createdAt: toIsoString(data.createdAt),
    };
  });

  return { users, metrics, loginLogs, config };
}

export async function banUserInFirestore(uid: string, reason: string): Promise<void> {
  try {
    await updateDoc(doc(db, "users", uid), {
      banned: true,
      banReason: (reason || "").trim().slice(0, 140) || "مخالفة سياسة الاستخدام",
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }

  try {
    await deleteDoc(doc(db, "leaderboard", uid));
  } catch {
    // Ignore if already absent from leaderboard
  }
}

export async function unbanUserInFirestore(user: ManagedUser): Promise<void> {
  try {
    await updateDoc(doc(db, "users", user.id), {
      banned: false,
      banReason: "",
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${user.id}`);
  }

  try {
    await setDoc(doc(db, "leaderboard", user.id), {
      uid: user.id,
      name: clampStr(user.name, "طالب درسلي", 60),
      xp: Math.max(0, Math.round(user.xp)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `leaderboard/${user.id}`);
  }
}

export async function deleteUserInFirestore(uid: string): Promise<void> {
  try {
    const filesSnap = await getDocs(query(collection(db, "users", uid, "savedFiles"), limit(50)));
    if (!filesSnap.empty) {
      const batch = writeBatch(db);
      filesSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  } catch {
    // Proceed even if empty
  }

  try {
    await deleteDoc(doc(db, "leaderboard", uid));
  } catch {
    // Ignore if absent
  }

  try {
    await deleteDoc(doc(db, "users", uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }
}

export async function adminSetUserXpInFirestore(
  user: ManagedUser,
  xp: number
): Promise<void> {
  const safeXp = Math.max(0, Math.min(1000000, Math.round(xp)));
  try {
    await updateDoc(doc(db, "users", user.id), {
      xp: safeXp,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${user.id}`);
  }

  if (!user.banned) {
    try {
      await setDoc(doc(db, "leaderboard", user.id), {
        uid: user.id,
        name: clampStr(user.name, "طالب درسلي", 60),
        xp: safeXp,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `leaderboard/${user.id}`);
    }
  }
}

export async function clearLoginLogsInFirestore(): Promise<void> {
  try {
    const snap = await getDocs(query(collection(db, "loginLogs"), limit(50)));
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, "loginLogs");
  }
}

export async function createFriendChallengeInFirestore(params: {
  challengeId: string;
  creatorUid: string;
  creatorName: string;
  title: string;
  subject: string;
  questions: import("../types").QuizQuestion[];
}): Promise<import("../types").FriendChallenge> {
  const safeId = clampStr(
    params.challengeId.replace(/[^a-zA-Z0-9_-]/g, "_"),
    `ch_${Date.now()}`,
    128
  );
  const cleanQuestions = params.questions.slice(0, 10).map((q) => ({
    question: String(q.question || "").slice(0, 500),
    options: Array.isArray(q.options) ? q.options.slice(0, 6).map((o) => String(o).slice(0, 240)) : [],
    correctIndex: Math.max(0, Math.min(5, Math.round(Number(q.correctIndex) || 0))),
    explanation: String(q.explanation || "").slice(0, 500),
    topicTag: String(q.topicTag || params.subject || "عام").slice(0, 60),
  }));

  const payload = {
    id: safeId,
    creatorUid: params.creatorUid,
    creatorName: clampStr(params.creatorName, "طالب درسلي", 60),
    title: clampStr(params.title, "تحدي درسلي", 120),
    subject: clampStr(params.subject, "عام", 40),
    questions: cleanQuestions,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "challenges", safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `challenges/${safeId}`);
  }

  return {
    id: safeId,
    creatorUid: params.creatorUid,
    creatorName: payload.creatorName,
    title: payload.title,
    subject: payload.subject,
    questions: cleanQuestions,
    createdAt: new Date().toISOString(),
  };
}

export async function fetchFriendChallengeFromFirestore(
  challengeId: string
): Promise<import("../types").FriendChallenge | null> {
  const safeId = challengeId.trim().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return null;
  try {
    const snap = await getDoc(doc(db, "challenges", safeId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: String(data.id || snap.id),
      creatorUid: String(data.creatorUid || ""),
      creatorName: String(data.creatorName || "صديقك"),
      title: String(data.title || "تحدي درسلي"),
      subject: String(data.subject || "عام"),
      questions: Array.isArray(data.questions) ? data.questions : [],
      createdAt: toIsoString(data.createdAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `challenges/${safeId}`);
  }
}

export async function submitChallengeAttemptInFirestore(params: {
  challengeId: string;
  uid: string;
  playerName: string;
  score: number;
  total: number;
}): Promise<void> {
  const safeChallengeId = params.challengeId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeUid = params.uid.replace(/[^a-zA-Z0-9_-]/g, "");
  const total = Math.max(1, Math.min(20, Math.round(params.total)));
  const score = Math.max(0, Math.min(total, Math.round(params.score)));
  const attemptRef = doc(db, "challenges", safeChallengeId, "attempts", safeUid);

  let existingSnap = null;
  try {
    existingSnap = await getDoc(attemptRef);
  } catch {
    existingSnap = null;
  }

  try {
    if (existingSnap?.exists()) {
      await updateDoc(attemptRef, {
        playerName: clampStr(params.playerName, "طالب درسلي", 60),
        score,
        total,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(attemptRef, {
        id: safeUid,
        uid: safeUid,
        challengeId: safeChallengeId,
        playerName: clampStr(params.playerName, "طالب درسلي", 60),
        score,
        total,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existingSnap?.exists() ? OperationType.UPDATE : OperationType.CREATE,
      `challenges/${safeChallengeId}/attempts/${safeUid}`
    );
  }
}

export async function fetchChallengeAttemptsFromFirestore(
  challengeId: string
): Promise<import("../types").ChallengeAttempt[]> {
  const safeChallengeId = challengeId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeChallengeId) return [];
  const path = `challenges/${safeChallengeId}/attempts`;
  try {
    const q = query(collection(db, path), orderBy("score", "desc"), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        uid: String(data.uid || d.id),
        challengeId: String(data.challengeId || safeChallengeId),
        playerName: String(data.playerName || "لاعب"),
        score: typeof data.score === "number" ? data.score : 0,
        total: typeof data.total === "number" ? data.total : 5,
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchStudyPlansFromFirestore(
  uid: string
): Promise<import("../types").StudyPlanDoc[]> {
  const path = `users/${uid}/studyPlans`;
  try {
    const q = query(collection(db, path), orderBy("updatedAt", "desc"), limit(15));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId || uid),
        title: String(data.title || "خطة المذاكرة"),
        examDate: String(data.examDate || ""),
        days: Array.isArray(data.days) ? data.days : [],
        completedTaskIds: Array.isArray(data.completedTaskIds) ? data.completedTaskIds : [],
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createStudyPlanInFirestore(
  uid: string,
  plan: import("../types").StudyPlanDoc
): Promise<void> {
  const safeId = clampStr(plan.id.replace(/[^a-zA-Z0-9_-]/g, "_"), `plan_${Date.now()}`, 128);
  const path = `users/${uid}/studyPlans/${safeId}`;
  try {
    await setDoc(doc(db, "users", uid, "studyPlans", safeId), {
      id: safeId,
      ownerId: uid,
      title: clampStr(plan.title, "خطة المذاكرة الذكية", 120),
      examDate: clampStr(plan.examDate, new Date().toISOString().slice(0, 10), 20),
      days: plan.days.slice(0, 30),
      completedTaskIds: (plan.completedTaskIds || []).slice(0, 150),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleStudyPlanTaskInFirestore(
  uid: string,
  planId: string,
  completedTaskIds: string[]
): Promise<void> {
  const safeId = planId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const path = `users/${uid}/studyPlans/${safeId}`;
  try {
    await updateDoc(doc(db, "users", uid, "studyPlans", safeId), {
      completedTaskIds: completedTaskIds.slice(0, 150),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudyPlanInFirestore(
  uid: string,
  planId: string
): Promise<void> {
  const safeId = planId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const path = `users/${uid}/studyPlans/${safeId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "studyPlans", safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
