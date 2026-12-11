import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase.ts';
import { SEED_CATEGORIES, SEED_COMMUNITY_PROFILES } from '../data/seedData.ts';
import {
  computeFirestoreMatches,
  type AnswersMap,
  type CandidateProfileRecord,
  type ConnectionLookup,
} from '@shared/matchingEngine.ts';
import type {
  AuthUser,
  ChatMessageItem,
  ConnectionRequestView,
  ConnectionStatus,
  ConversationSummary,
  DashboardSummary,
  MatchRule,
  MatchSummary,
  NotificationItem,
  ProfileData,
  QuestionCategoryItem,
  QuestionItem,
  QuestionType,
  RoomArrangement,
  RoommateUserType,
  RoomPreferencesData,
} from '@shared/types.ts';
import {
  SUPER_REQUEST,
  currentWeekKey,
  limitsFor,
  PlanLimitError,
  splitMatchesByPlan,
} from '@shared/plans.ts';
import {
  currentMonthKey,
  fetchBoostedMemberIds,
  fetchPremiumMemberIds,
  fetchSuperUsage,
  fetchUsage,
  hasActivePremium,
  requestsUsedThisMonth,
  superUsedThisWeek,
} from './premiumService.ts';
import { fetchVerifiedMemberIds } from './verificationService.ts';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function clampStr(val: string | null | undefined, max: number): string {
  return String(val || '').trim().slice(0, max);
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function getProfileCompletionPercent(profile: ProfileData, prefs: RoomPreferencesData): number {
  const checks = [
    profile.displayName.trim().length >= 2,
    profile.bio.trim().length >= 10,
    profile.occupation.trim().length >= 2,
    profile.currentCity.trim().length >= 2,
    profile.preferredLocation.trim().length >= 2,
    profile.lifestyleIntro.trim().length >= 10,
    prefs.preferredCity.trim().length >= 2,
    prefs.moveInDate.trim().length >= 4,
    prefs.minBudget > 0 && prefs.maxBudget >= prefs.minBudget,
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

function splitProfileDoc(
  userId: string,
  pData: Record<string, unknown>,
  uData?: Record<string, unknown>
): { profile: ProfileData; roomPreferences: RoomPreferencesData } {
  const updatedAt = toIso(pData.updatedAt);
  const ageNum = typeof pData.age === 'number' ? pData.age : 0;
  const profile: ProfileData = {
    id: userId,
    userId,
    displayName: String(pData.displayName || 'Member'),
    avatarUrl: pData.avatarUrl ? String(pData.avatarUrl) : null,
    bio: String(pData.bio || ''),
    age: ageNum > 0 ? ageNum : null,
    occupation: String(pData.occupation || ''),
    currentCity: String(pData.currentCity || ''),
    preferredLocation: String(pData.preferredLocation || ''),
    languages: Array.isArray(pData.languages) ? pData.languages.map(String) : ['English'],
    lifestyleIntro: String(pData.lifestyleIntro || ''),
    isAvailable: Boolean(pData.isAvailable ?? true),
    profileCompleted: Boolean(pData.profileCompleted ?? false),
    questionnaireCompleted: Boolean(pData.questionnaireCompleted ?? false),
    visibilityShowAge: Boolean(pData.visibilityShowAge ?? true),
    visibilityShowOccupation: Boolean(pData.visibilityShowOccupation ?? true),
    visibilityShowCity: Boolean(pData.visibilityShowCity ?? true),
    visibilityShowBio: Boolean(pData.visibilityShowBio ?? true),
    visibilityIsDiscoverable: Boolean(pData.isDiscoverable ?? true),
    notificationMatches: Boolean(uData?.notificationMatches ?? true),
    notificationRequests: Boolean(uData?.notificationRequests ?? true),
    notificationMessages: Boolean(uData?.notificationMessages ?? true),
    updatedAt,
  };

  const userType: RoommateUserType =
    pData.userType === 'has_room' ? 'has_room' : 'seeking_room';

  const roomPreferences: RoomPreferencesData = {
    id: userId,
    userId,
    userType,
    minBudget: Number(pData.minBudget ?? 6000),
    maxBudget: Number(pData.maxBudget ?? 12000),
    preferredCity: String(pData.preferredCity || 'Bangkok'),
    preferredNeighborhood: String(pData.preferredNeighborhood || ''),
    moveInDate: String(pData.moveInDate || '2027-01-15'),
    roomArrangement: (String(pData.roomArrangement || 'private') as RoomArrangement),
    specificRequirements: String(pData.specificRequirements || ''),
    roomRentShare: Number(pData.roomRentShare ?? 0),
    electricityRate: String(pData.electricityRate || ''),
    waterFee: String(pData.waterFee || ''),
    otherSharedCosts: String(pData.otherSharedCosts || ''),
    roomDescription: String(pData.roomDescription || ''),
    roomPhotos: Array.isArray(pData.roomPhotos) ? pData.roomPhotos.map(String).slice(0, 4) : [],
    updatedAt,
  };

  return { profile, roomPreferences };
}

const SEED_PROFILE_BY_ID = new Map(SEED_COMMUNITY_PROFILES.map((p) => [p.userId, p]));

function docToCandidateRecord(userId: string, d: Record<string, unknown>): CandidateProfileRecord {
  const seedFallback = SEED_PROFILE_BY_ID.get(userId);
  const needsSeedOverlay =
    Boolean(seedFallback) &&
    (!d.userType || Number(d.minBudget || 0) < 3000 || String(d.preferredCity || '') !== 'Bangkok');

  if (needsSeedOverlay && seedFallback) {
    return {
      userId,
      displayName: String(d.displayName || seedFallback.displayName),
      avatarUrl: String(d.avatarUrl || seedFallback.avatarUrl),
      bio: seedFallback.bio,
      age: typeof d.age === 'number' && d.age > 0 ? d.age : seedFallback.age,
      occupation: String(d.occupation || seedFallback.occupation),
      currentCity: seedFallback.currentCity,
      preferredLocation: seedFallback.preferredLocation,
      languages: seedFallback.languages,
      lifestyleIntro: seedFallback.lifestyleIntro,
      isAvailable: Boolean(d.isAvailable ?? true),
      profileCompleted: Boolean(d.profileCompleted ?? true),
      questionnaireCompleted: Boolean(d.questionnaireCompleted ?? true),
      isDiscoverable: Boolean(d.isDiscoverable ?? true),
      visibilityShowAge: Boolean(d.visibilityShowAge ?? true),
      visibilityShowOccupation: Boolean(d.visibilityShowOccupation ?? true),
      visibilityShowCity: Boolean(d.visibilityShowCity ?? true),
      visibilityShowBio: Boolean(d.visibilityShowBio ?? true),
      userType: seedFallback.userType,
      minBudget: seedFallback.minBudget,
      maxBudget: seedFallback.maxBudget,
      preferredCity: seedFallback.preferredCity,
      preferredNeighborhood: seedFallback.preferredNeighborhood,
      moveInDate: seedFallback.moveInDate,
      roomArrangement: seedFallback.roomArrangement,
      specificRequirements: seedFallback.specificRequirements,
      roomRentShare: seedFallback.roomRentShare,
      electricityRate: seedFallback.electricityRate,
      waterFee: seedFallback.waterFee,
      otherSharedCosts: seedFallback.otherSharedCosts,
      roomDescription: seedFallback.roomDescription,
      roomPhotos: seedFallback.roomPhotos,
      status: String(d.status || 'active'),
    };
  }

  return {
    userId,
    displayName: String(d.displayName || 'Member'),
    avatarUrl: String(d.avatarUrl || ''),
    bio: String(d.bio || ''),
    age: typeof d.age === 'number' ? d.age : 0,
    occupation: String(d.occupation || ''),
    currentCity: String(d.currentCity || ''),
    preferredLocation: String(d.preferredLocation || ''),
    languages: Array.isArray(d.languages) ? d.languages.map(String) : ['English'],
    lifestyleIntro: String(d.lifestyleIntro || ''),
    isAvailable: Boolean(d.isAvailable ?? true),
    profileCompleted: Boolean(d.profileCompleted ?? false),
    questionnaireCompleted: Boolean(d.questionnaireCompleted ?? false),
    isDiscoverable: Boolean(d.isDiscoverable ?? true),
    visibilityShowAge: Boolean(d.visibilityShowAge ?? true),
    visibilityShowOccupation: Boolean(d.visibilityShowOccupation ?? true),
    visibilityShowCity: Boolean(d.visibilityShowCity ?? true),
    visibilityShowBio: Boolean(d.visibilityShowBio ?? true),
    userType: d.userType === 'has_room' ? 'has_room' : 'seeking_room',
    minBudget: Number(d.minBudget ?? 6000),
    maxBudget: Number(d.maxBudget ?? 12000),
    preferredCity: String(d.preferredCity || ''),
    preferredNeighborhood: String(d.preferredNeighborhood || ''),
    moveInDate: String(d.moveInDate || ''),
    roomArrangement: (String(d.roomArrangement || 'private') as RoomArrangement),
    specificRequirements: String(d.specificRequirements || ''),
    roomRentShare: Number(d.roomRentShare ?? 0),
    electricityRate: String(d.electricityRate || ''),
    waterFee: String(d.waterFee || ''),
    otherSharedCosts: String(d.otherSharedCosts || ''),
    roomDescription: String(d.roomDescription || ''),
    roomPhotos: Array.isArray(d.roomPhotos) ? d.roomPhotos.map(String).slice(0, 4) : [],
    status: String(d.status || 'active'),
  };
}

export async function checkIsAdmin(firebaseUser: FirebaseUser): Promise<boolean> {
  if (!firebaseUser.emailVerified) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', firebaseUser.uid));
    return snap.exists();
  } catch (e) {
    console.error('checkIsAdmin failed', e);
    return false;
  }
}

export async function ensureFirestoreSeeded(isAdmin: boolean): Promise<void> {
  if (!isAdmin) return;

  const optionIdByQuestionSlugAndValue = new Map<string, string>();
  const questionIdBySlug = new Map<string, { id: string; type: QuestionType }>();
  const allQuestionPayloads: { id: string; data: Record<string, unknown> }[] = [];

  for (const cat of SEED_CATEGORIES) {
    cat.questions.forEach((q, idx) => {
      questionIdBySlug.set(q.slug, { id: q.id, type: q.questionType });
      const options = (q.options || []).map((o, oIdx) => {
        optionIdByQuestionSlugAndValue.set(`${q.slug}:${o.value}`, o.id);
        return {
          id: o.id,
          questionId: q.id,
          value: o.value,
          label: o.label,
          numericScore: o.numericScore,
          displayOrder: oIdx + 1,
          isActive: true,
        };
      });

      allQuestionPayloads.push({
        id: q.id,
        data: {
          categoryId: cat.id,
          slug: q.slug,
          promptText: q.promptText,
          helpText: q.helpText,
          questionType: q.questionType,
          isRequired: q.isRequired,
          isActive: true,
          displayOrder: idx + 1,
          matchRule: q.matchRule,
          strengthLabel: q.strengthLabel,
          conflictLabel: q.conflictLabel,
          options,
        },
      });
    });
  }

  // 1. Seed question_categories if empty
  try {
    const existingCats = await getDocs(
      query(collection(db, 'question_categories'), where('isActive', '==', true))
    );
    if (existingCats.empty) {
      const catBatch = writeBatch(db);
      for (const cat of SEED_CATEGORIES) {
        catBatch.set(doc(db, 'question_categories', cat.id), {
          slug: cat.slug,
          name: cat.name,
          description: cat.description,
          weightPercent: cat.weightPercent,
          displayOrder: cat.displayOrder,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await catBatch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'question_categories');
  }

  // 2. Seed questions in chunks of 8 to stay safely within Firestore's 20 exists()/batch rule limit
  try {
    const existingQs = await getDocs(
      query(collection(db, 'questions'), where('isActive', '==', true))
    );
    if (existingQs.empty) {
      const CHUNK_SIZE = 8;
      for (let i = 0; i < allQuestionPayloads.length; i += CHUNK_SIZE) {
        const chunk = allQuestionPayloads.slice(i, i + CHUNK_SIZE);
        const qBatch = writeBatch(db);
        for (const item of chunk) {
          qBatch.set(doc(db, 'questions', item.id), {
            ...item.data,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await qBatch.commit();
      }
    } else {
      // Auto-migrate legacy USD budget tier labels to THB if needed
      const budgetQSnap = await getDoc(doc(db, 'questions', 'q_budget_tier'));
      if (budgetQSnap.exists()) {
        const opts = (budgetQSnap.data()?.options || []) as { label?: string }[];
        if (opts.some((o) => String(o.label || '').includes('$'))) {
          const thbBudgetPayload = allQuestionPayloads.find((p) => p.id === 'q_budget_tier');
          if (thbBudgetPayload) {
            await updateDoc(doc(db, 'questions', 'q_budget_tier'), {
              options: thbBudgetPayload.data.options,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'questions');
  }

  // 3. Seed or migrate community roommate profiles + responses in chunks of 4 members
  try {
    const firstSeedId = SEED_COMMUNITY_PROFILES[0]?.userId;
    const firstSeedSnap = firstSeedId ? await getDoc(doc(db, 'profiles', firstSeedId)) : null;
    if (!firstSeedSnap || !firstSeedSnap.exists()) {
      const MEMBER_CHUNK = 4;
      for (let i = 0; i < SEED_COMMUNITY_PROFILES.length; i += MEMBER_CHUNK) {
        const chunk = SEED_COMMUNITY_PROFILES.slice(i, i + MEMBER_CHUNK);
        const memberBatch = writeBatch(db);

        for (const member of chunk) {
          memberBatch.set(doc(db, 'profiles', member.userId), {
            userId: member.userId,
            displayName: clampStr(member.displayName, 60),
            avatarUrl: clampStr(member.avatarUrl, 200000),
            bio: clampStr(member.bio, 500),
            age: member.age,
            occupation: clampStr(member.occupation, 80),
            currentCity: clampStr(member.currentCity, 80),
            preferredLocation: clampStr(member.preferredLocation, 120),
            languages: member.languages.slice(0, 10),
            lifestyleIntro: clampStr(member.lifestyleIntro, 600),
            isAvailable: true,
            profileCompleted: true,
            questionnaireCompleted: true,
            isDiscoverable: true,
            visibilityShowAge: true,
            visibilityShowOccupation: true,
            visibilityShowCity: true,
            visibilityShowBio: true,
            userType: member.userType,
            minBudget: member.minBudget,
            maxBudget: member.maxBudget,
            preferredCity: clampStr(member.preferredCity, 80),
            preferredNeighborhood: clampStr(member.preferredNeighborhood, 80),
            moveInDate: clampStr(member.moveInDate, 30),
            roomArrangement: member.roomArrangement,
            specificRequirements: clampStr(member.specificRequirements, 400),
            roomRentShare: member.roomRentShare,
            electricityRate: clampStr(member.electricityRate, 120),
            waterFee: clampStr(member.waterFee, 120),
            otherSharedCosts: clampStr(member.otherSharedCosts, 240),
            roomDescription: clampStr(member.roomDescription, 600),
            roomPhotos: member.roomPhotos.slice(0, 4),
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const answers: AnswersMap = {};
          for (const [slug, val] of Object.entries(member.answersBySlug)) {
            const qMeta = questionIdBySlug.get(slug);
            if (!qMeta) continue;
            if (qMeta.type === 'text') {
              answers[qMeta.id] = { selectedOptionIds: [], textAnswer: String(val).slice(0, 500) };
            } else if (Array.isArray(val)) {
              const ids = val
                .map((v) => optionIdByQuestionSlugAndValue.get(`${slug}:${v}`))
                .filter((x): x is string => Boolean(x));
              answers[qMeta.id] = { selectedOptionIds: ids, textAnswer: '' };
            } else {
              const optId = optionIdByQuestionSlugAndValue.get(`${slug}:${val}`);
              if (optId) {
                answers[qMeta.id] = { selectedOptionIds: [optId], textAnswer: '' };
              }
            }
          }

          memberBatch.set(doc(db, 'questionnaire_responses', member.userId), {
            userId: member.userId,
            isDiscoverable: true,
            answers,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await memberBatch.commit();
      }
    } else {
      const existingSnaps = await Promise.all(
        SEED_COMMUNITY_PROFILES.map((m) => getDoc(doc(db, 'profiles', m.userId)))
      );

      const toCreate: typeof SEED_COMMUNITY_PROFILES = [];
      const toMigrate: typeof SEED_COMMUNITY_PROFILES = [];

      SEED_COMMUNITY_PROFILES.forEach((member, idx) => {
        const snap = existingSnaps[idx];
        if (!snap || !snap.exists()) {
          toCreate.push(member);
        } else {
          const data = snap.data() || {};
          if (
            data.userType !== member.userType ||
            Number(data.minBudget || 0) < 3000 ||
            data.preferredCity !== 'Bangkok' ||
            String(data.bio || '').includes('Austin') ||
            (member.userType === 'has_room' && (!Array.isArray(data.roomPhotos) || data.roomPhotos.length === 0))
          ) {
            toMigrate.push(member);
          }
        }
      });

      const MEMBER_CHUNK = 4;

      for (let i = 0; i < toCreate.length; i += MEMBER_CHUNK) {
        const chunk = toCreate.slice(i, i + MEMBER_CHUNK);
        const createBatch = writeBatch(db);
        for (const member of chunk) {
          createBatch.set(doc(db, 'profiles', member.userId), {
            userId: member.userId,
            displayName: clampStr(member.displayName, 60),
            avatarUrl: clampStr(member.avatarUrl, 200000),
            bio: clampStr(member.bio, 500),
            age: member.age,
            occupation: clampStr(member.occupation, 80),
            currentCity: clampStr(member.currentCity, 80),
            preferredLocation: clampStr(member.preferredLocation, 120),
            languages: member.languages.slice(0, 10),
            lifestyleIntro: clampStr(member.lifestyleIntro, 600),
            isAvailable: true,
            profileCompleted: true,
            questionnaireCompleted: true,
            isDiscoverable: true,
            visibilityShowAge: true,
            visibilityShowOccupation: true,
            visibilityShowCity: true,
            visibilityShowBio: true,
            userType: member.userType,
            minBudget: member.minBudget,
            maxBudget: member.maxBudget,
            preferredCity: clampStr(member.preferredCity, 80),
            preferredNeighborhood: clampStr(member.preferredNeighborhood, 80),
            moveInDate: clampStr(member.moveInDate, 30),
            roomArrangement: member.roomArrangement,
            specificRequirements: clampStr(member.specificRequirements, 400),
            roomRentShare: member.roomRentShare,
            electricityRate: clampStr(member.electricityRate, 120),
            waterFee: clampStr(member.waterFee, 120),
            otherSharedCosts: clampStr(member.otherSharedCosts, 240),
            roomDescription: clampStr(member.roomDescription, 600),
            roomPhotos: member.roomPhotos.slice(0, 4),
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const answers: AnswersMap = {};
          for (const [slug, val] of Object.entries(member.answersBySlug)) {
            const qMeta = questionIdBySlug.get(slug);
            if (!qMeta) continue;
            if (qMeta.type === 'text') {
              answers[qMeta.id] = { selectedOptionIds: [], textAnswer: String(val).slice(0, 500) };
            } else if (Array.isArray(val)) {
              const ids = val
                .map((v) => optionIdByQuestionSlugAndValue.get(`${slug}:${v}`))
                .filter((x): x is string => Boolean(x));
              answers[qMeta.id] = { selectedOptionIds: ids, textAnswer: '' };
            } else {
              const optId = optionIdByQuestionSlugAndValue.get(`${slug}:${val}`);
              if (optId) {
                answers[qMeta.id] = { selectedOptionIds: [optId], textAnswer: '' };
              }
            }
          }

          createBatch.set(doc(db, 'questionnaire_responses', member.userId), {
            userId: member.userId,
            isDiscoverable: true,
            answers,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await createBatch.commit();
      }

      for (let i = 0; i < toMigrate.length; i += MEMBER_CHUNK) {
        const chunk = toMigrate.slice(i, i + MEMBER_CHUNK);
        const migrateBatch = writeBatch(db);
        for (const member of chunk) {
          migrateBatch.update(doc(db, 'profiles', member.userId), {
            bio: clampStr(member.bio, 500),
            lifestyleIntro: clampStr(member.lifestyleIntro, 600),
            languages: member.languages.slice(0, 10),
            specificRequirements: clampStr(member.specificRequirements, 400),
            currentCity: clampStr(member.currentCity, 80),
            preferredLocation: clampStr(member.preferredLocation, 120),
            preferredCity: clampStr(member.preferredCity, 80),
            preferredNeighborhood: clampStr(member.preferredNeighborhood, 80),
            userType: member.userType,
            minBudget: member.minBudget,
            maxBudget: member.maxBudget,
            roomRentShare: member.roomRentShare,
            electricityRate: clampStr(member.electricityRate, 120),
            waterFee: clampStr(member.waterFee, 120),
            otherSharedCosts: clampStr(member.otherSharedCosts, 240),
            roomDescription: clampStr(member.roomDescription, 600),
            roomPhotos: member.roomPhotos.slice(0, 4),
            updatedAt: serverTimestamp(),
          });
        }
        await migrateBatch.commit();
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'profiles');
  }
}

const inFlightBootstrap = new Map<
  string,
  Promise<{
    user: AuthUser;
    profile: ProfileData;
    roomPreferences: RoomPreferencesData;
  }>
>();

export async function bootstrapUserRecords(
  firebaseUser: FirebaseUser,
  displayNameOverride?: string
): Promise<{
  user: AuthUser;
  profile: ProfileData;
  roomPreferences: RoomPreferencesData;
}> {
  const existing = inFlightBootstrap.get(firebaseUser.uid);
  if (existing) return existing;

  const task = runBootstrapUserRecords(firebaseUser, displayNameOverride).finally(() => {
    inFlightBootstrap.delete(firebaseUser.uid);
  });
  inFlightBootstrap.set(firebaseUser.uid, task);
  return task;
}

async function runBootstrapUserRecords(
  firebaseUser: FirebaseUser,
  displayNameOverride?: string
): Promise<{
  user: AuthUser;
  profile: ProfileData;
  roomPreferences: RoomPreferencesData;
}> {
  const uid = firebaseUser.uid;
  const rawEmail = clampStr(firebaseUser.email || 'user@roomierader.app', 200);
  const email = rawEmail.length >= 3 ? rawEmail : 'user@roomierader.app';
  const displayName = clampStr(
    displayNameOverride || firebaseUser.displayName || email.split('@')[0] || 'Member',
    60
  );
  const safeName = displayName.length >= 2 ? displayName : `${displayName || 'New'} User`.slice(0, 60);
  const avatarUrl = clampStr(firebaseUser.photoURL || '', 500);

  const isAdmin = await checkIsAdmin(firebaseUser);
  await ensureFirestoreSeeded(isAdmin);

  let userSnap;
  let profileSnap;
  let respSnap;
  try {
    [userSnap, profileSnap, respSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDoc(doc(db, 'profiles', uid)),
      getDoc(doc(db, 'questionnaire_responses', uid)),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  const batch = writeBatch(db);
  let needsCommit = false;

  if (!userSnap.exists()) {
    needsCommit = true;
    batch.set(doc(db, 'users', uid), {
      userId: uid,
      email,
      status: 'active',
      notificationMatches: true,
      notificationRequests: true,
      notificationMessages: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (!profileSnap.exists()) {
    needsCommit = true;
    batch.set(doc(db, 'profiles', uid), {
      userId: uid,
      displayName: safeName,
      avatarUrl,
      bio: '',
      age: 0,
      occupation: '',
      currentCity: 'Bangkok',
      preferredLocation: 'Bangkok, Thailand',
      languages: ['English', 'Thai'],
      lifestyleIntro: '',
      isAvailable: true,
      profileCompleted: false,
      questionnaireCompleted: false,
      isDiscoverable: true,
      visibilityShowAge: true,
      visibilityShowOccupation: true,
      visibilityShowCity: true,
      visibilityShowBio: true,
      userType: 'seeking_room',
      minBudget: 6000,
      maxBudget: 12000,
      preferredCity: 'Bangkok',
      preferredNeighborhood: 'Sukhumvit / Asok',
      moveInDate: '2027-01-15',
      roomArrangement: 'private',
      specificRequirements: '',
      roomRentShare: 0,
      electricityRate: '',
      waterFee: '',
      otherSharedCosts: '',
      roomDescription: '',
      roomPhotos: [],
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    // Auto-adjust legacy non-Bangkok / USD user profile to Bangkok, Thailand + THB defaults
    const existingP = profileSnap.data() || {};
    const existingCity = String(existingP.preferredCity || '');
    const existingMax = Number(existingP.maxBudget || 0);
    if (existingCity.toLowerCase() !== 'bangkok' || existingMax < 3000) {
      needsCommit = true;
      const updatePatch: Record<string, unknown> = {
        currentCity: 'Bangkok',
        preferredCity: 'Bangkok',
        preferredLocation: existingP.preferredNeighborhood && existingCity.toLowerCase() === 'bangkok'
          ? `Bangkok — ${String(existingP.preferredNeighborhood)}`
          : 'Bangkok — Sukhumvit / Asok',
        preferredNeighborhood:
          existingCity.toLowerCase() === 'bangkok' && existingP.preferredNeighborhood
            ? String(existingP.preferredNeighborhood)
            : 'Sukhumvit / Asok',
        updatedAt: serverTimestamp(),
      };
      if (existingMax < 3000) {
        updatePatch.minBudget = 6000;
        updatePatch.maxBudget = 12000;
      }
      batch.update(doc(db, 'profiles', uid), updatePatch);
    }
  }

  if (!respSnap.exists()) {
    needsCommit = true;
    batch.set(doc(db, 'questionnaire_responses', uid), {
      userId: uid,
      isDiscoverable: true,
      answers: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (needsCommit) {
    try {
      await batch.commit();
      [userSnap, profileSnap] = await Promise.all([
        getDoc(doc(db, 'users', uid)),
        getDoc(doc(db, 'profiles', uid)),
      ]);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
  }

  const uData = (userSnap.data() || {}) as Record<string, unknown>;
  const pData = (profileSnap.data() || {}) as Record<string, unknown>;
  const { profile, roomPreferences } = splitProfileDoc(uid, pData, uData);

  const authUser: AuthUser = {
    id: uid,
    email: String(uData.email || email),
    role: isAdmin ? 'admin' : 'user',
    status: (String(uData.status || 'active') as AuthUser['status']),
    createdAt: toIso(uData.createdAt),
  };

  return { user: authUser, profile, roomPreferences };
}

export async function fetchProfileAndPrefs(uid: string): Promise<{
  profile: ProfileData;
  roomPreferences: RoomPreferencesData;
  completionPercent: number;
}> {
  try {
    const [uSnap, pSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDoc(doc(db, 'profiles', uid)),
    ]);
    const { profile, roomPreferences } = splitProfileDoc(
      uid,
      (pSnap.data() || {}) as Record<string, unknown>,
      (uSnap.data() || {}) as Record<string, unknown>
    );
    return {
      profile,
      roomPreferences,
      completionPercent: getProfileCompletionPercent(profile, roomPreferences),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `profiles/${uid}`);
  }
}

export async function saveProfileAndPrefs(
  uid: string,
  input: {
    displayName: string;
    avatarUrl?: string | null;
    bio: string;
    age: number | null;
    occupation: string;
    currentCity: string;
    preferredLocation: string;
    languages: string[];
    lifestyleIntro: string;
    isAvailable: boolean;
    visibilityShowAge: boolean;
    visibilityShowOccupation: boolean;
    visibilityShowCity: boolean;
    visibilityShowBio: boolean;
    visibilityIsDiscoverable: boolean;
    userType: RoommateUserType;
    minBudget: number;
    maxBudget: number;
    preferredCity: string;
    preferredNeighborhood: string;
    moveInDate: string;
    roomArrangement: RoomArrangement;
    specificRequirements: string;
    roomRentShare: number;
    electricityRate: string;
    waterFee: string;
    otherSharedCosts: string;
    roomDescription: string;
    roomPhotos: string[];
  }
): Promise<{
  profile: ProfileData;
  roomPreferences: RoomPreferencesData;
  completionPercent: number;
}> {
  const displayName = clampStr(input.displayName, 60);
  const preferredCity = 'Bangkok';
  const preferredNeighborhood = clampStr(input.preferredNeighborhood, 80);
  const preferredLocation = clampStr(
    preferredNeighborhood ? `Bangkok — ${preferredNeighborhood}` : 'Bangkok, Thailand',
    120
  );
  const currentCity = clampStr(
    input.currentCity && input.currentCity.toLowerCase().includes('bangkok')
      ? input.currentCity
      : 'Bangkok',
    80
  );
  const moveInDate = clampStr(input.moveInDate, 30);

  const profileCompleted =
    displayName.length >= 2 &&
    preferredLocation.length >= 2 &&
    preferredCity.length >= 2 &&
    moveInDate.length >= 4;

  const languages = input.languages
    .map((s) => clampStr(s, 40))
    .filter(Boolean)
    .slice(0, 10);

  const isHasRoom = input.userType === 'has_room';
  const safeMinBudget = Math.max(500, Math.min(200000, Math.round(input.minBudget)));
  const safeMaxBudget = Math.max(safeMinBudget, Math.min(300000, Math.round(input.maxBudget)));
  const safeRoomRent = isHasRoom
    ? Math.max(0, Math.min(300000, Math.round(input.roomRentShare || 0)))
    : 0;
  const safeRoomPhotos = isHasRoom
    ? (input.roomPhotos || []).filter((u) => typeof u === 'string' && u.length > 0).slice(0, 4)
    : [];

  const patch: Record<string, unknown> = {
    displayName,
    bio: clampStr(input.bio, 500),
    age: input.age !== null && input.age >= 18 && input.age <= 100 ? input.age : 0,
    occupation: clampStr(input.occupation, 80),
    currentCity,
    preferredLocation,
    languages: languages.length > 0 ? languages : ['English', 'Thai'],
    lifestyleIntro: clampStr(input.lifestyleIntro, 600),
    isAvailable: input.isAvailable,
    profileCompleted,
    isDiscoverable: input.visibilityIsDiscoverable,
    visibilityShowAge: input.visibilityShowAge,
    visibilityShowOccupation: input.visibilityShowOccupation,
    visibilityShowCity: input.visibilityShowCity,
    visibilityShowBio: input.visibilityShowBio,
    userType: isHasRoom ? 'has_room' : 'seeking_room',
    minBudget: safeMinBudget,
    maxBudget: safeMaxBudget,
    preferredCity,
    preferredNeighborhood,
    moveInDate,
    roomArrangement: input.roomArrangement,
    specificRequirements: clampStr(input.specificRequirements, 400),
    roomRentShare: safeRoomRent,
    electricityRate: isHasRoom ? clampStr(input.electricityRate, 120) : '',
    waterFee: isHasRoom ? clampStr(input.waterFee, 120) : '',
    otherSharedCosts: isHasRoom ? clampStr(input.otherSharedCosts, 240) : '',
    roomDescription: isHasRoom ? clampStr(input.roomDescription, 600) : '',
    roomPhotos: safeRoomPhotos,
    updatedAt: serverTimestamp(),
  };

  if (input.avatarUrl !== undefined) {
    patch.avatarUrl = clampStr(input.avatarUrl || '', 200000);
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'profiles', uid), patch);
    batch.update(doc(db, 'questionnaire_responses', uid), {
      isDiscoverable: input.visibilityIsDiscoverable,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return await fetchProfileAndPrefs(uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${uid}`);
  }
}

export async function saveAvatarUrl(uid: string, avatarUrl: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      avatarUrl: clampStr(avatarUrl, 200000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${uid}`);
  }
}

export async function saveNotificationPreferences(
  uid: string,
  prefs: {
    notificationMatches: boolean;
    notificationRequests: boolean;
    notificationMessages: boolean;
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      notificationMatches: prefs.notificationMatches,
      notificationRequests: prefs.notificationRequests,
      notificationMessages: prefs.notificationMessages,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function fetchCategoriesAndQuestions(includeInactive = false): Promise<QuestionCategoryItem[]> {
  try {
    const catQuery = includeInactive
      ? collection(db, 'question_categories')
      : query(collection(db, 'question_categories'), where('isActive', '==', true));
    const qQuery = includeInactive
      ? collection(db, 'questions')
      : query(collection(db, 'questions'), where('isActive', '==', true));

    const [catSnap, qSnap] = await Promise.all([getDocs(catQuery), getDocs(qQuery)]);

    if (catSnap.empty) {
      // Fallback to read-only blueprint defaults if an admin hasn't seeded yet
      return SEED_CATEGORIES.map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        description: c.description,
        weightPercent: c.weightPercent,
        displayOrder: c.displayOrder,
        isActive: true,
        questions: c.questions.map((q, idx) => ({
          id: q.id,
          categoryId: c.id,
          slug: q.slug,
          promptText: q.promptText,
          helpText: q.helpText,
          questionType: q.questionType,
          isRequired: q.isRequired,
          isActive: true,
          displayOrder: idx + 1,
          matchRule: q.matchRule,
          strengthLabel: q.strengthLabel,
          conflictLabel: q.conflictLabel,
          options: (q.options || []).map((o, oIdx) => ({
            id: o.id,
            questionId: q.id,
            value: o.value,
            label: o.label,
            numericScore: o.numericScore,
            displayOrder: oIdx + 1,
            isActive: true,
          })),
        })),
      }));
    }

    const qByCat = new Map<string, QuestionItem[]>();
    qSnap.forEach((docSnap) => {
      const d = docSnap.data();
      const catId = String(d.categoryId);
      const list = qByCat.get(catId) || [];
      const rawOpts = Array.isArray(d.options) ? d.options : [];
      list.push({
        id: docSnap.id,
        categoryId: catId,
        slug: String(d.slug),
        promptText: String(d.promptText),
        helpText: String(d.helpText || ''),
        questionType: String(d.questionType) as QuestionType,
        isRequired: Boolean(d.isRequired),
        isActive: Boolean(d.isActive),
        displayOrder: Number(d.displayOrder || 0),
        matchRule: String(d.matchRule || 'ordinal') as MatchRule,
        strengthLabel: String(d.strengthLabel || ''),
        conflictLabel: String(d.conflictLabel || ''),
        options: rawOpts.map((o: Record<string, unknown>, idx: number) => ({
          id: String(o.id),
          questionId: docSnap.id,
          value: String(o.value),
          label: String(o.label),
          numericScore: o.numericScore !== null && o.numericScore !== undefined ? Number(o.numericScore) : null,
          displayOrder: Number(o.displayOrder ?? idx + 1),
          isActive: Boolean(o.isActive ?? true),
        })),
      });
      qByCat.set(catId, list);
    });

    const categories: QuestionCategoryItem[] = [];
    catSnap.forEach((docSnap) => {
      const d = docSnap.data();
      const qs = (qByCat.get(docSnap.id) || []).sort((a, b) => a.displayOrder - b.displayOrder);
      categories.push({
        id: docSnap.id,
        slug: String(d.slug),
        name: String(d.name),
        description: String(d.description || ''),
        weightPercent: Number(d.weightPercent || 0),
        displayOrder: Number(d.displayOrder || 0),
        isActive: Boolean(d.isActive),
        questions: qs,
      });
    });

    return categories.sort((a, b) => a.displayOrder - b.displayOrder);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'question_categories');
  }
}

export async function fetchUserQuestionnaire(uid: string): Promise<{
  categories: QuestionCategoryItem[];
  answers: AnswersMap;
  completionPercent: number;
  answeredRequiredCount: number;
  totalRequiredCount: number;
}> {
  const categories = await fetchCategoriesAndQuestions(false);
  let answers: AnswersMap = {};
  try {
    const snap = await getDoc(doc(db, 'questionnaire_responses', uid));
    if (snap.exists()) {
      const raw = snap.data().answers;
      if (raw && typeof raw === 'object') {
        answers = raw as AnswersMap;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `questionnaire_responses/${uid}`);
  }

  const allQuestions = categories.flatMap((c) => c.questions);
  const reqQuestions = allQuestions.filter((q) => q.isRequired);
  const answeredRequiredCount = reqQuestions.filter((q) => {
    const a = answers[q.id];
    return Boolean(a && (a.selectedOptionIds.length > 0 || a.textAnswer.trim().length > 0));
  }).length;

  const completionPercent =
    reqQuestions.length > 0
      ? Math.min(100, Math.round((answeredRequiredCount / reqQuestions.length) * 100))
      : 100;

  return {
    categories,
    answers,
    completionPercent,
    answeredRequiredCount,
    totalRequiredCount: reqQuestions.length,
  };
}

export async function saveUserQuestionnaireAnswers(
  uid: string,
  allAnswers: AnswersMap,
  requiredQuestionIds: string[],
  markCompleted: boolean
): Promise<{ questionnaireCompleted: boolean; missingRequiredIds: string[] }> {
  const sanitized: AnswersMap = {};
  const entries = Object.entries(allAnswers).slice(0, 100);
  for (const [qId, val] of entries) {
    sanitized[qId] = {
      selectedOptionIds: (val.selectedOptionIds || []).slice(0, 15).map(String),
      textAnswer: clampStr(val.textAnswer, 500),
    };
  }

  const missingRequiredIds = requiredQuestionIds.filter((qId) => {
    const a = sanitized[qId];
    return !(a && (a.selectedOptionIds.length > 0 || a.textAnswer.trim().length > 0));
  });

  if (markCompleted && missingRequiredIds.length > 0) {
    return { questionnaireCompleted: false, missingRequiredIds };
  }

  const isCompleted = missingRequiredIds.length === 0;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'questionnaire_responses', uid), {
      answers: sanitized,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'profiles', uid), {
      questionnaireCompleted: isCompleted,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { questionnaireCompleted: isCompleted, missingRequiredIds: [] };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `questionnaire_responses/${uid}`);
  }
}

export async function fetchComputedMatches(
  uid: string,
  options?: { includeSameUserType?: boolean }
): Promise<MatchSummary[]> {
  try {
    const [
      selfProfileSnap,
      selfRespSnap,
      categories,
      profilesSnap,
      respsSnap,
      favSnap,
      connSnap,
      blocksByMeSnap,
      blocksOnMeSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'profiles', uid)),
      getDoc(doc(db, 'questionnaire_responses', uid)),
      fetchCategoriesAndQuestions(false),
      getDocs(
        query(
          collection(db, 'profiles'),
          where('isDiscoverable', '==', true),
          where('status', '==', 'active')
        )
      ),
      getDocs(query(collection(db, 'questionnaire_responses'), where('isDiscoverable', '==', true))),
      getDocs(query(collection(db, 'favorites'), where('userId', '==', uid))),
      getDocs(
        query(collection(db, 'connection_requests'), where('participantIds', 'array-contains', uid))
      ),
      getDocs(query(collection(db, 'blocks'), where('blockerId', '==', uid))),
      getDocs(query(collection(db, 'blocks'), where('blockedUserId', '==', uid))),
    ]);

    if (!selfProfileSnap.exists()) return [];
    const selfProfile = docToCandidateRecord(uid, selfProfileSnap.data());
    if (!selfProfile.questionnaireCompleted) return [];

    const selfAnswers: AnswersMap =
      selfRespSnap.exists() && selfRespSnap.data().answers
        ? (selfRespSnap.data().answers as AnswersMap)
        : {};

    const candidates: CandidateProfileRecord[] = [];
    profilesSnap.forEach((d) => {
      candidates.push(docToCandidateRecord(d.id, d.data()));
    });

    const answersByUserId = new Map<string, AnswersMap>();
    respsSnap.forEach((d) => {
      const ans = d.data().answers;
      if (ans && typeof ans === 'object') {
        answersByUserId.set(d.id, ans as AnswersMap);
      }
    });

    const favoriteSet = new Set<string>();
    favSnap.forEach((d) => favoriteSet.add(String(d.data().targetUserId)));

    const blockedIds = new Set<string>();
    blocksByMeSnap.forEach((d) => blockedIds.add(String(d.data().blockedUserId)));
    blocksOnMeSnap.forEach((d) => blockedIds.add(String(d.data().blockerId)));

    const connList: { updatedAt: string; otherId: string; info: ConnectionLookup }[] = [];
    connSnap.forEach((d) => {
      const data = d.data();
      const status = String(data.status) as ConnectionStatus;
      if (status === 'cancelled') return;
      const isSender = String(data.senderId) === uid;
      const otherId = isSender ? String(data.receiverId) : String(data.senderId);
      connList.push({
        updatedAt: toIso(data.updatedAt),
        otherId,
        info: {
          id: d.id,
          status,
          direction: isSender ? 'sent' : 'received',
          conversationId: data.conversationId ? String(data.conversationId) : null,
        },
      });
    });

    const connectionsByOtherId = new Map<string, ConnectionLookup>();
    for (const item of connList.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
      if (!connectionsByOtherId.has(item.otherId)) {
        connectionsByOtherId.set(item.otherId, item.info);
      }
    }

    const [premiumIds, boostedIds, verifiedIds] = await Promise.all([
      fetchPremiumMemberIds(),
      fetchBoostedMemberIds(),
      fetchVerifiedMemberIds(),
    ]);
    return computeFirestoreMatches({
      selfProfile,
      selfAnswers,
      candidates,
      answersByUserId,
      categories,
      favoriteSet,
      connectionsByOtherId,
      blockedIds,
      strictOppositeUserType: !options?.includeSameUserType,
    }).map((m) => ({
      ...m,
      isPremium: premiumIds.has(m.candidateUserId),
      isBoosted: boostedIds.has(m.candidateUserId),
      isVerified: verifiedIds.has(m.candidateUserId),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'profiles');
  }
}

/** Whether the signed-in user is the administrator `uid`, who has no plan limits. */
async function isSignedInAdmin(uid: string): Promise<boolean> {
  return auth.currentUser?.uid === uid && checkIsAdmin(auth.currentUser);
}

async function removeFavorite(uid: string, targetUserId: string): Promise<void> {
  const usage = await fetchUsage(uid);
  const batch = writeBatch(db);
  batch.delete(doc(db, 'favorites', `${uid}_${targetUserId}`));
  if (usage.favoriteIds.includes(targetUserId)) {
    batch.set(doc(db, 'usage', uid), {
      ...usage,
      favoriteIds: usage.favoriteIds.filter((id) => id !== targetUserId),
      lastFavoriteId: targetUserId,
    });
  }
  await batch.commit();
}

export async function toggleFavoriteTarget(uid: string, targetUserId: string): Promise<boolean> {
  const favId = `${uid}_${targetUserId}`;
  const ref = doc(db, 'favorites', favId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await removeFavorite(uid, targetUserId);
      return false;
    }

    const [usage, isPremium, isAdmin, saved] = await Promise.all([
      fetchUsage(uid),
      hasActivePremium(uid),
      isSignedInAdmin(uid),
      getDocs(query(collection(db, 'favorites'), where('userId', '==', uid))),
    ]);
    const limit = limitsFor(isPremium, isAdmin).favorites;
    if (saved.size >= limit) {
      throw new PlanLimitError(
        `Free accounts can save ${limit} favorites. Remove one or upgrade to Premium.`
      );
    }

    const batch = writeBatch(db);
    batch.set(ref, { userId: uid, targetUserId, createdAt: serverTimestamp() });
    if (!usage.favoriteIds.includes(targetUserId)) {
      batch.set(doc(db, 'usage', uid), {
        ...usage,
        favoriteIds: [...usage.favoriteIds, targetUserId],
        lastFavoriteId: targetUserId,
      });
    }
    await batch.commit();
    return true;
  } catch (err) {
    if (err instanceof PlanLimitError) throw err;
    handleFirestoreError(err, OperationType.WRITE, `favorites/${favId}`);
  }
}

export async function fetchConnectionsList(uid: string): Promise<ConnectionRequestView[]> {
  try {
    const [connSnap, matches] = await Promise.all([
      getDocs(
        query(collection(db, 'connection_requests'), where('participantIds', 'array-contains', uid))
      ),
      fetchComputedMatches(uid).catch(() => [] as MatchSummary[]),
    ]);

    const matchByUserId = new Map(matches.map((m) => [m.candidateUserId, m]));
    const rows: {
      id: string;
      senderId: string;
      receiverId: string;
      status: ConnectionStatus;
      introMessage: string;
      isSuper: boolean;
      conversationId: string | null;
      createdAt: string;
      updatedAt: string;
      otherId: string;
      direction: 'sent' | 'received';
    }[] = [];

    connSnap.forEach((d) => {
      const data = d.data();
      const status = String(data.status) as ConnectionStatus;
      if (status === 'cancelled') return;
      const isSender = String(data.senderId) === uid;
      rows.push({
        id: d.id,
        senderId: String(data.senderId),
        receiverId: String(data.receiverId),
        status,
        introMessage: String(data.introMessage || ''),
        isSuper: data.isSuper === true,
        conversationId: data.conversationId ? String(data.conversationId) : null,
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
        otherId: isSender ? String(data.receiverId) : String(data.senderId),
        direction: isSender ? 'sent' : 'received',
      });
    });

    const missingOtherIds = [...new Set(rows.map((r) => r.otherId))].filter(
      (id) => !matchByUserId.has(id)
    );
    const fetchedProfiles = new Map<string, CandidateProfileRecord>();
    await Promise.all(
      missingOtherIds.map(async (otherId) => {
        try {
          const snap = await getDoc(doc(db, 'profiles', otherId));
          if (snap.exists()) {
            fetchedProfiles.set(otherId, docToCandidateRecord(otherId, snap.data()));
          }
        } catch {
          // ignore unavailable profile
        }
      })
    );

    return rows
      .map((r) => {
        const m = matchByUserId.get(r.otherId);
        const p = fetchedProfiles.get(r.otherId);
        return {
          id: r.id,
          senderId: r.senderId,
          receiverId: r.receiverId,
          status: r.status,
          introMessage: r.introMessage,
          isSuper: r.isSuper,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
          direction: r.direction,
          otherUser: {
            userId: r.otherId,
            displayName: m?.displayName || p?.displayName || 'RoomieRader Member',
            avatarUrl: m?.avatarUrl || (p?.avatarUrl || null),
            preferredLocation: m?.preferredLocation || p?.preferredLocation || '',
            occupation: m?.occupation || p?.occupation || null,
            overallScore: m ? m.overallScore : null,
            matchLabel: m ? m.matchLabel : null,
          },
          conversationId: r.conversationId,
        };
      })
      .sort(
        (a, b) =>
          Number(b.isSuper && b.status === 'pending') - Number(a.isSuper && a.status === 'pending') ||
          b.updatedAt.localeCompare(a.updatedAt)
      );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'connection_requests');
  }
}

export async function sendConnectionRequest(
  senderId: string,
  senderName: string,
  receiverId: string,
  introMessage: string,
  options?: { isSuper?: boolean }
): Promise<string> {
  const isSuper = options?.isSuper === true;
  if (senderId === receiverId) {
    throw new Error('You cannot send a connection request to yourself.');
  }

  try {
    const existingSnap = await getDocs(
      query(collection(db, 'connection_requests'), where('participantIds', 'array-contains', senderId))
    );
    for (const d of existingSnap.docs) {
      const data = d.data();
      const parts = Array.isArray(data.participantIds) ? data.participantIds : [];
      if (parts.includes(receiverId) && (data.status === 'pending' || data.status === 'accepted')) {
        throw new Error(
          data.status === 'accepted'
            ? 'You are already connected with this roommate.'
            : 'A pending connection request already exists.'
        );
      }
    }

    const [usage, isPremium, isAdmin] = await Promise.all([
      fetchUsage(senderId),
      hasActivePremium(senderId),
      isSignedInAdmin(senderId),
    ]);
    const used = requestsUsedThisMonth(usage);
    const limit = limitsFor(isPremium, isAdmin).requestsPerMonth;
    if (used >= limit) {
      throw new PlanLimitError(
        isPremium
          ? `You have used all ${limit} connection requests for this month.`
          : `Free accounts can send ${limit} connection requests per month. Upgrade to Premium to send more.`
      );
    }

    let superUsed = 0;
    if (isSuper) {
      if (!isPremium && !isAdmin) {
        throw new PlanLimitError('Super requests are a Premium feature.');
      }
      superUsed = superUsedThisWeek(await fetchSuperUsage(senderId));
      if (superUsed >= SUPER_REQUEST.perWeek) {
        throw new PlanLimitError(
          `You have used all ${SUPER_REQUEST.perWeek} Super requests this week. They reset every 7 days.`
        );
      }
    }

    const reqId = makeDocId('conn');
    // The security rules require this notification to share the request's ID.
    const notifId = reqId;
    const batch = writeBatch(db);
    batch.set(doc(db, 'connection_requests', reqId), {
      senderId,
      receiverId,
      participantIds: [senderId, receiverId],
      status: 'pending',
      introMessage: clampStr(introMessage, isSuper ? SUPER_REQUEST.maxChars : 400),
      ...(isSuper ? { isSuper: true } : {}),
      conversationId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (isSuper) {
      batch.set(doc(db, 'super_usage', senderId), {
        weekKey: currentWeekKey(),
        count: superUsed + 1,
        lastRequestId: reqId,
      });
    }
    batch.set(doc(db, 'usage', senderId), {
      ...usage,
      requestMonth: currentMonthKey(),
      requestCount: used + 1,
      lastRequestId: reqId,
    });
    batch.set(doc(db, 'notifications', notifId), {
      userId: receiverId,
      actorId: senderId,
      type: 'connection_request',
      title: isSuper ? 'New super request' : 'New connection request',
      body: clampStr(
        isSuper
          ? `${senderName} sent you a Super request to connect as a potential roommate.`
          : `${senderName} wants to connect as a potential roommate.`,
        300
      ),
      linkPath: '/connections',
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return reqId;
  } catch (err) {
    if (
      err instanceof PlanLimitError ||
      (err instanceof Error && (err.message.includes('already') || err.message.includes('yourself')))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, 'connection_requests');
  }
}

export async function respondToConnectionRequest(
  requestId: string,
  actorUid: string,
  actorName: string,
  action: 'accept' | 'reject' | 'cancel'
): Promise<{ status: ConnectionStatus; conversationId?: string }> {
  const reqRef = doc(db, 'connection_requests', requestId);
  try {
    const snap = await getDoc(reqRef);
    if (!snap.exists()) throw new Error('Connection request not found.');
    const data = snap.data();

    if (action === 'cancel') {
      await updateDoc(reqRef, {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
      return { status: 'cancelled' };
    }

    if (action === 'reject') {
      await updateDoc(reqRef, {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
      return { status: 'rejected' };
    }

    // Accept atomically: update connection_request + create conversation + notify sender
    const conversationId = makeDocId('conv');
    const notifId = makeDocId('notif');
    const participantIds = [String(data.senderId), String(data.receiverId)];
    const batch = writeBatch(db);

    batch.update(reqRef, {
      status: 'accepted',
      conversationId,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'conversations', conversationId), {
      connectionRequestId: requestId,
      participantIds,
      lastMessageText: '',
      lastMessageSenderId: '',
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      userId: String(data.senderId),
      actorId: actorUid,
      type: 'connection_accepted',
      title: 'Connection accepted',
      body: clampStr(`${actorName} accepted your connection request. You can now chat privately.`, 300),
      linkPath: `/messages?conversation=${conversationId}`,
      isRead: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { status: 'accepted', conversationId };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `connection_requests/${requestId}`);
  }
}

/** True when the other person's latest message is newer than this user's last view. */
function hasUnread(data: Record<string, unknown>, uid: string, myReadAt: string | null): boolean {
  if (!data.lastMessageText || !data.lastMessageSenderId || data.lastMessageSenderId === uid) return false;
  return !myReadAt || toIso(data.lastMessageAt) > myReadAt;
}

export function subscribeConversations(
  uid: string,
  onUpdate: (conversations: ConversationSummary[]) => void
): Unsubscribe {
  const q = query(collection(db, 'conversations'), where('participantIds', 'array-contains', uid));
  let rawConvs: { id: string; data: Record<string, unknown> }[] = [];
  const profileMap = new Map<string, { displayName: string; avatarUrl: string | null; preferredLocation: string }>();
  // This user's last view of each conversation. A missing entry means it is still loading.
  const myReads = new Map<string, string | null>();
  const readUnsubs = new Map<string, Unsubscribe>();
  let ready = false;
  let stopped = false;

  const emit = () => {
    if (!ready || stopped) return;
    const list: ConversationSummary[] = rawConvs
      .map(({ id, data }) => {
        const parts = Array.isArray(data.participantIds) ? data.participantIds.map(String) : [];
        const otherId = parts.find((p) => p !== uid) || '';
        const other = profileMap.get(otherId) || {
          displayName: 'RoomieRader Member',
          avatarUrl: null,
          preferredLocation: '',
        };
        const lastText = String(data.lastMessageText || '');
        const lastSender = String(data.lastMessageSenderId || '');
        const lastAt = toIso(data.lastMessageAt || data.updatedAt);
        const myReadAt = myReads.get(id);

        return {
          id,
          connectionRequestId: String(data.connectionRequestId || ''),
          otherUser: {
            userId: otherId,
            displayName: other.displayName,
            avatarUrl: other.avatarUrl,
            preferredLocation: other.preferredLocation,
          },
          lastMessage: lastText
            ? {
                id: `${id}_last`,
                senderId: lastSender,
                content: lastText,
                createdAt: lastAt,
              }
            : null,
          unreadCount: myReadAt !== undefined && hasUnread(data, uid, myReadAt) ? 1 : 0,
          updatedAt: lastAt,
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    onUpdate(list);
  };

  const watchMyRead = (conversationId: string) => {
    if (readUnsubs.has(conversationId)) return;
    readUnsubs.set(
      conversationId,
      onSnapshot(
        doc(db, 'conversations', conversationId, 'reads', uid),
        (snap) => {
          // Estimate the server time so the label clears as soon as the chat is viewed.
          const lastReadAt = snap.data({ serverTimestamps: 'estimate' })?.lastReadAt;
          myReads.set(conversationId, lastReadAt ? toIso(lastReadAt) : null);
          emit();
        },
        (error) => {
          console.warn('Unable to load read receipt', error);
          myReads.set(conversationId, null);
          emit();
        }
      )
    );
  };

  const unsubscribeList = onSnapshot(
    q,
    async (snap) => {
      if (stopped) return;
      rawConvs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
      rawConvs.forEach((c) => watchMyRead(c.id));
      const otherIds = [
        ...new Set(
          rawConvs
            .map((c) => {
              const parts = Array.isArray(c.data.participantIds) ? c.data.participantIds.map(String) : [];
              return parts.find((id) => id !== uid) || '';
            })
            .filter(Boolean)
        ),
      ];

      await Promise.all(
        otherIds.map(async (otherId) => {
          try {
            const pSnap = await getDoc(doc(db, 'profiles', otherId));
            if (pSnap.exists()) {
              const p = pSnap.data();
              profileMap.set(otherId, {
                displayName: String(p.displayName || 'Member'),
                avatarUrl: p.avatarUrl ? String(p.avatarUrl) : null,
                preferredLocation: String(p.preferredLocation || ''),
              });
            }
          } catch {
            // ignore
          }
        })
      );

      ready = true;
      emit();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'conversations');
    }
  );

  return () => {
    stopped = true;
    unsubscribeList();
    readUnsubs.forEach((unsubscribe) => unsubscribe());
  };
}

export function subscribeConversationMessages(
  conversationId: string,
  onUpdate: (messages: ChatMessageItem[]) => void
): Unsubscribe {
  const path = `conversations/${conversationId}/messages`;
  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    where('conversationId', '==', conversationId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: ChatMessageItem[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            conversationId,
            senderId: String(data.senderId),
            senderName: String(data.senderName || 'Member'),
            content: String(data.content || ''),
            createdAt: toIso(data.createdAt),
            // The server timestamp is still empty while the message is being sent.
            pending: !data.createdAt,
          };
        })
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

/** Records that this user has viewed the conversation up to now. */
export async function markConversationRead(conversationId: string, uid: string): Promise<void> {
  try {
    await setDoc(doc(db, 'conversations', conversationId, 'reads', uid), {
      lastReadAt: serverTimestamp(),
    });
  } catch (err) {
    // A missing receipt must never interrupt the chat.
    console.warn('Unable to save read receipt', err);
  }
}

/** Reports when the other participant last viewed the conversation. */
export function subscribeReadReceipt(
  conversationId: string,
  otherUid: string,
  onUpdate: (lastReadAt: string | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'conversations', conversationId, 'reads', otherUid),
    (snap) => {
      const lastReadAt = snap.data()?.lastReadAt;
      onUpdate(lastReadAt ? toIso(lastReadAt) : null);
    },
    (error) => {
      console.warn('Unable to load read receipt', error);
      onUpdate(null);
    }
  );
}

export async function sendChatMessage(
  conversationId: string,
  senderId: string,
  senderName: string,
  receiverId: string,
  content: string
): Promise<void> {
  const clean = clampStr(content, 2000);
  if (!clean) throw new Error('Message cannot be empty.');
  const msgId = makeDocId('msg');
  const notifId = makeDocId('notif');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'conversations', conversationId, 'messages', msgId), {
      conversationId,
      senderId,
      senderName: clampStr(senderName, 60),
      content: clean,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'conversations', conversationId), {
      lastMessageText: clampStr(clean, 200),
      lastMessageSenderId: senderId,
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (receiverId) {
      batch.set(doc(db, 'notifications', notifId), {
        userId: receiverId,
        actorId: senderId,
        type: 'message',
        title: clampStr(`New message from ${senderName}`, 120),
        body: clampStr(clean, 140),
        linkPath: `/messages?conversation=${conversationId}`,
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${conversationId}/messages/${msgId}`);
  }
}

export function subscribeNotifications(
  uid: string,
  onUpdate: (items: NotificationItem[]) => void
): Unsubscribe {
  const q = query(collection(db, 'notifications'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list: NotificationItem[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            type: String(data.type || 'info'),
            title: String(data.title || ''),
            body: String(data.body || ''),
            linkPath: String(data.linkPath || '/dashboard'),
            isRead: Boolean(data.isRead),
            createdAt: toIso(data.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 30);
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'notifications');
    }
  );
}

export async function markAllNotificationsRead(uid: string): Promise<void> {
  try {
    const snap = await getDocs(query(collection(db, 'notifications'), where('userId', '==', uid)));
    const batch = writeBatch(db);
    let count = 0;
    snap.forEach((d) => {
      if (!d.data().isRead) {
        batch.update(d.ref, { isRead: true });
        count += 1;
      }
    });
    if (count > 0) await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

export async function fetchDashboardSummary(
  uid: string,
  isPremium: boolean
): Promise<DashboardSummary> {
  const [{ completionPercent: profileCompletionPercent }, qData, matches, connections] =
    await Promise.all([
      fetchProfileAndPrefs(uid),
      fetchUserQuestionnaire(uid),
      fetchComputedMatches(uid).catch(() => [] as MatchSummary[]),
      fetchConnectionsList(uid).catch(() => [] as ConnectionRequestView[]),
    ]);

  const pendingReceived = connections.filter((c) => c.status === 'pending' && c.direction === 'received');
  const savedProfiles = matches.filter((m) => m.isFavorited);
  const avgScore =
    matches.length > 0
      ? Math.round(matches.reduce((s, m) => s + m.overallScore, 0) / matches.length)
      : 0;

  let unreadMessagesCount = 0;
  try {
    const convSnap = await getDocs(
      query(collection(db, 'conversations'), where('participantIds', 'array-contains', uid))
    );
    const unread = await Promise.all(
      convSnap.docs.map(async (d) => {
        const readSnap = await getDoc(doc(db, 'conversations', d.id, 'reads', uid)).catch(() => null);
        const lastReadAt = readSnap?.data()?.lastReadAt;
        return hasUnread(d.data(), uid, lastReadAt ? toIso(lastReadAt) : null);
      })
    );
    unreadMessagesCount = unread.filter(Boolean).length;
  } catch {
    unreadMessagesCount = 0;
  }

  return {
    profileCompletionPercent,
    questionnaireCompletionPercent: qData.completionPercent,
    answeredRequiredCount: qData.answeredRequiredCount,
    totalRequiredCount: qData.totalRequiredCount,
    totalMatches: matches.length,
    averageCompatibility: avgScore,
    pendingReceivedRequests: pendingReceived.length,
    favoritesCount: savedProfiles.length,
    unreadMessagesCount,
    topMatches: splitMatchesByPlan(matches, isPremium).visible.slice(0, 4),
    visibleMatches: splitMatchesByPlan(matches, isPremium).visible.length,
    recentRequests: pendingReceived.slice(0, 5),
    savedProfiles: savedProfiles.slice(0, 4),
  };
}

export async function submitUserReport(params: {
  reporterId: string;
  reporterName: string;
  reportedUserId: string;
  reportedName: string;
  reason: string;
  details: string;
}): Promise<void> {
  const reportId = makeDocId('rep');
  try {
    await setDoc(doc(db, 'reports', reportId), {
      reporterId: params.reporterId,
      reportedUserId: params.reportedUserId,
      reporterName: clampStr(params.reporterName, 60),
      reportedName: clampStr(params.reportedName, 60),
      reason: clampStr(params.reason, 100),
      details: clampStr(params.details, 1000),
      status: 'open',
      adminNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${reportId}`);
  }
}

export async function fetchBlockedUsers(
  uid: string
): Promise<{ userId: string; displayName: string; createdAt: string }[]> {
  try {
    const snap = await getDocs(query(collection(db, 'blocks'), where('blockerId', '==', uid)));
    return snap.docs.map((d) => ({
      userId: String(d.data().blockedUserId),
      displayName: String(d.data().blockedDisplayName || 'Blocked User'),
      createdAt: toIso(d.data().createdAt),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'blocks');
  }
}

export async function blockTargetUser(
  blockerId: string,
  blockedUserId: string,
  blockedDisplayName: string
): Promise<void> {
  const blockId = `${blockerId}_${blockedUserId}`;
  try {
    await setDoc(doc(db, 'blocks', blockId), {
      blockerId,
      blockedUserId,
      blockedDisplayName: clampStr(blockedDisplayName, 60),
      createdAt: serverTimestamp(),
    });
    try {
      await removeFavorite(blockerId, blockedUserId);
    } catch {
      // ignore if not favorited
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `blocks/${blockId}`);
  }
}

export async function unblockTargetUser(blockerId: string, blockedUserId: string): Promise<void> {
  const blockId = `${blockerId}_${blockedUserId}`;
  try {
    await deleteDoc(doc(db, 'blocks', blockId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `blocks/${blockId}`);
  }
}

export async function deleteOwnAccountRecords(uid: string): Promise<void> {
  const subscription = (await getDoc(doc(db, 'subscriptions', uid))).data();
  if (subscription?.cardRenews) {
    throw new Error('Cancel your card subscription on the Premium page before deleting your account.');
  }
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'profiles', uid));
    batch.delete(doc(db, 'questionnaire_responses', uid));
    batch.delete(doc(db, 'users', uid));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
  }
}

// ==================== ADMIN FIRESTORE OPERATIONS ====================

export async function fetchAdminDashboardData(): Promise<{
  overview: {
    totalUsers: number;
    completedProfiles: number;
    totalConnections: number;
    openReports: number;
    totalMessages: number;
    activeQuestions: number;
  };
  categories: QuestionCategoryItem[];
  users: {
    id: string;
    email: string;
    role: 'user' | 'admin';
    status: 'active' | 'suspended' | 'deactivated';
    createdAt: string;
    displayName: string;
    preferredLocation: string;
    profileCompleted: boolean;
    questionnaireCompleted: boolean;
  }[];
  reports: {
    id: string;
    reason: string;
    details: string;
    status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
    adminNotes: string;
    createdAt: string;
    reportedUserId: string;
    reporterName: string;
    reportedName: string;
    reportedUserStatus: string;
  }[];
}> {
  try {
    const [categories, profilesSnap, usersSnap, connsSnap, reportsSnap, adminsSnap] = await Promise.all([
      fetchCategoriesAndQuestions(true),
      getDocs(collection(db, 'profiles')),
      getDocs(collection(db, 'users')),
      getDocs(collection(db, 'connection_requests')),
      getDocs(collection(db, 'reports')),
      getDocs(collection(db, 'admins')),
    ]);

    const adminUids = new Set<string>();
    adminsSnap.forEach((d) => adminUids.add(d.id));

    const emailByUid = new Map<string, string>();
    usersSnap.forEach((d) => emailByUid.set(d.id, String(d.data().email || '')));

    const statusByUid = new Map<string, string>();
    const usersList: {
      id: string;
      email: string;
      role: 'user' | 'admin';
      status: 'active' | 'suspended' | 'deactivated';
      createdAt: string;
      displayName: string;
      preferredLocation: string;
      profileCompleted: boolean;
      questionnaireCompleted: boolean;
    }[] = [];

    let completedProfiles = 0;
    profilesSnap.forEach((d) => {
      const data = d.data();
      const status = (String(data.status || 'active') as 'active' | 'suspended' | 'deactivated');
      statusByUid.set(d.id, status);
      const profDone = Boolean(data.profileCompleted);
      const qDone = Boolean(data.questionnaireCompleted);
      if (profDone && qDone) completedProfiles += 1;

      const email = emailByUid.get(d.id) || (d.id.startsWith('seed_') ? 'Community directory profile' : '—');
      usersList.push({
        id: d.id,
        email,
        role: adminUids.has(d.id) ? 'admin' : 'user',
        status,
        createdAt: toIso(data.createdAt),
        displayName: String(data.displayName || 'Unnamed'),
        preferredLocation: String(data.preferredLocation || ''),
        profileCompleted: profDone,
        questionnaireCompleted: qDone,
      });
    });

    let acceptedConnections = 0;
    connsSnap.forEach((d) => {
      if (d.data().status === 'accepted') acceptedConnections += 1;
    });

    let openReports = 0;
    const reportsList = reportsSnap.docs
      .map((d) => {
        const data = d.data();
        const status = String(data.status || 'open') as 'open' | 'reviewed' | 'resolved' | 'dismissed';
        if (status === 'open') openReports += 1;
        return {
          id: d.id,
          reason: String(data.reason || ''),
          details: String(data.details || ''),
          status,
          adminNotes: String(data.adminNotes || ''),
          createdAt: toIso(data.createdAt),
          reportedUserId: String(data.reportedUserId || ''),
          reporterName: String(data.reporterName || 'Member'),
          reportedName: String(data.reportedName || 'Member'),
          reportedUserStatus: statusByUid.get(String(data.reportedUserId)) || 'active',
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const activeQuestions = categories
      .flatMap((c) => c.questions)
      .filter((q) => q.isActive).length;

    return {
      overview: {
        totalUsers: usersList.length,
        completedProfiles,
        totalConnections: acceptedConnections,
        openReports,
        totalMessages: acceptedConnections,
        activeQuestions,
      },
      categories,
      users: usersList.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      reports: reportsList,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin');
  }
}

export async function updateAdminCategoryWeights(
  weights: { id: string; weightPercent: number; isActive: boolean }[]
): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const w of weights) {
      batch.update(doc(db, 'question_categories', w.id), {
        weightPercent: Math.max(0, Math.min(100, Math.round(w.weightPercent))),
        isActive: w.isActive,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'question_categories');
  }
}

export async function createAdminQuestion(input: {
  categoryId: string;
  promptText: string;
  helpText: string;
  questionType: QuestionType;
  isRequired: boolean;
  matchRule: MatchRule;
  strengthLabel: string;
  conflictLabel: string;
  options: { label: string; numericScore: number | null }[];
}): Promise<void> {
  const qId = makeDocId('q_custom');
  const slug = `custom_${Date.now()}`;
  const formattedOptions = input.options.slice(0, 15).map((opt, idx) => ({
    id: `${qId}_opt_${idx + 1}`,
    questionId: qId,
    value: `opt_${idx + 1}`,
    label: clampStr(opt.label, 120),
    numericScore: opt.numericScore,
    displayOrder: idx + 1,
    isActive: true,
  }));

  try {
    await setDoc(doc(db, 'questions', qId), {
      categoryId: input.categoryId,
      slug,
      promptText: clampStr(input.promptText, 240),
      helpText: clampStr(input.helpText, 240),
      questionType: input.questionType,
      isRequired: input.isRequired,
      isActive: true,
      displayOrder: 50,
      matchRule: input.matchRule,
      strengthLabel: clampStr(input.strengthLabel, 180),
      conflictLabel: clampStr(input.conflictLabel, 180),
      options: formattedOptions,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `questions/${qId}`);
  }
}

export async function updateAdminQuestion(
  questionId: string,
  patch: { isActive?: boolean; isRequired?: boolean }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'questions', questionId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `questions/${questionId}`);
  }
}

export async function updateAdminUserStatus(
  targetUid: string,
  status: 'active' | 'suspended' | 'deactivated'
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'profiles', targetUid), {
      status,
      updatedAt: serverTimestamp(),
    });
    const userDoc = await getDoc(doc(db, 'users', targetUid));
    if (userDoc.exists()) {
      batch.update(doc(db, 'users', targetUid), {
        status,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${targetUid}`);
  }
}

export async function moderateAdminReport(
  reportId: string,
  reportedUserId: string,
  status: 'reviewed' | 'resolved' | 'dismissed',
  adminNotes: string,
  suspendReportedUser: boolean
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'reports', reportId), {
      status,
      adminNotes: clampStr(adminNotes, 500),
      updatedAt: serverTimestamp(),
    });
    if (suspendReportedUser) {
      batch.update(doc(db, 'profiles', reportedUserId), {
        status: 'suspended',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reports/${reportId}`);
  }
}
