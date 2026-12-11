import { formatCurrency } from './format.ts';
import type {
  CategoryScoreBreakdown,
  ConnectionStatus,
  MatchSummary,
  QuestionCategoryItem,
  QuestionOptionItem,
  RoomArrangement,
  RoommateUserType,
} from './types.ts';

export interface CandidateProfileRecord {
  userId: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  age: number;
  occupation: string;
  currentCity: string;
  preferredLocation: string;
  languages: string[];
  lifestyleIntro: string;
  isAvailable: boolean;
  profileCompleted: boolean;
  questionnaireCompleted: boolean;
  isDiscoverable: boolean;
  visibilityShowAge: boolean;
  visibilityShowOccupation: boolean;
  visibilityShowCity: boolean;
  visibilityShowBio: boolean;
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
  status: string;
}

export type AnswersMap = Record<string, { selectedOptionIds: string[]; textAnswer: string }>;

export interface ConnectionLookup {
  id: string;
  status: ConnectionStatus;
  direction: 'sent' | 'received';
  conversationId: string | null;
}

export function getMatchLabel(score: number): MatchSummary['matchLabel'] {
  if (score >= 90) return 'Excellent Match';
  if (score >= 80) return 'Great Match';
  if (score >= 70) return 'Good Match';
  return 'Potential Match';
}

function computeBudgetCompatibility(
  aMin: number,
  aMax: number,
  bMin: number,
  bMax: number
): { score: number; strength?: string; conflict?: string } {
  const overlapStart = Math.max(aMin, bMin);
  const overlapEnd = Math.min(aMax, bMax);
  if (overlapEnd >= overlapStart) {
    const overlapSpan = overlapEnd - overlapStart;
    const minSpan = Math.max(100, Math.min(aMax - aMin, bMax - bMin));
    const ratio = Math.min(1, (overlapSpan + 100) / (minSpan + 100));
    const score = Math.round(78 + ratio * 22);
    return {
      score,
      strength: 'Your monthly accommodation budgets overlap cleanly.',
    };
  }
  const gap = overlapStart - overlapEnd;
  const avgMid = Math.max(2000, (aMin + aMax + bMin + bMax) / 4);
  const penalty = Math.min(1, gap / (avgMid * 0.6));
  const score = Math.max(15, Math.round(70 * (1 - penalty)));
  return {
    score,
    conflict: `Monthly budget ranges differ by about ${formatCurrency(gap)}/mo.`,
  };
}

function computeLocationCompatibility(
  aCity: string,
  aNeighborhood: string,
  bCity: string,
  bNeighborhood: string
): { score: number; strength?: string; conflict?: string } {
  const cityA = aCity.trim().toLowerCase();
  const cityB = bCity.trim().toLowerCase();
  if (!cityA || !cityB) return { score: 75 };
  if (cityA === cityB) {
    const nA = aNeighborhood.trim().toLowerCase();
    const nB = bNeighborhood.trim().toLowerCase();
    if (nA && nB && (nA.includes(nB) || nB.includes(nA))) {
      return {
        score: 100,
        strength: `Both are searching in ${bCity} with matching neighborhood preferences.`,
      };
    }
    return {
      score: 88,
      strength: `Both prefer living in ${bCity}.`,
    };
  }
  return {
    score: 35,
    conflict: `Preferred cities currently differ (${aCity} vs. ${bCity}).`,
  };
}

function computeMoveInCompatibility(
  aDate: string,
  bDate: string
): { score: number; strength?: string; conflict?: string } {
  const tA = Date.parse(aDate);
  const tB = Date.parse(bDate);
  if (Number.isNaN(tA) || Number.isNaN(tB)) return { score: 80 };
  const diffDays = Math.abs(tA - tB) / (1000 * 60 * 60 * 24);
  if (diffDays <= 21) return { score: 100, strength: 'Target move-in dates are closely aligned.' };
  if (diffDays <= 45) return { score: 80 };
  if (diffDays <= 90) return { score: 58, conflict: 'Preferred move-in dates are roughly 2–3 months apart.' };
  return { score: 35, conflict: 'Target move-in dates are more than 3 months apart.' };
}

function computeRoomArrangementCompatibility(
  aArr: RoomArrangement,
  bArr: RoomArrangement
): { score: number; strength?: string; conflict?: string } {
  if (aArr === bArr) {
    return {
      score: 100,
      strength: `Both prefer a ${aArr === 'flexible' ? 'flexible' : `${aArr} bedroom`} arrangement.`,
    };
  }
  if (aArr === 'flexible' || bArr === 'flexible') return { score: 82 };
  return {
    score: 25,
    conflict: 'One prefers a private bedroom while the other is looking for a shared room.',
  };
}

function computeUserTypeCompatibility(
  aType: RoommateUserType,
  bType: RoommateUserType
): { score: number; strength?: string; conflict?: string } {
  if (aType !== bType) {
    return {
      score: 100,
      strength:
        bType === 'has_room'
          ? 'Already has a room ready to share rent, electricity, and water costs with you.'
          : 'Looking for a room to move into and share your room fees and utilities.',
    };
  }
  if (aType === 'seeking_room') {
    return {
      score: 85,
      strength: 'Both are looking for a new place and can search for a shared room together.',
    };
  }
  return {
    score: 45,
    conflict: 'Both already have a room available — discuss which place is the better fit.',
  };
}

export function computeFirestoreMatches(params: {
  selfProfile: CandidateProfileRecord;
  selfAnswers: AnswersMap;
  candidates: CandidateProfileRecord[];
  answersByUserId: Map<string, AnswersMap>;
  categories: QuestionCategoryItem[];
  favoriteSet: Set<string>;
  connectionsByOtherId: Map<string, ConnectionLookup>;
  blockedIds: Set<string>;
  strictOppositeUserType?: boolean;
}): MatchSummary[] {
  const {
    selfProfile,
    selfAnswers,
    candidates,
    answersByUserId,
    categories,
    favoriteSet,
    connectionsByOtherId,
    blockedIds,
    strictOppositeUserType = true,
  } = params;

  const activeCategories = categories.filter((c) => c.isActive);
  const optionById = new Map<string, QuestionOptionItem>();
  const questionBounds = new Map<string, { min: number; max: number }>();

  for (const cat of activeCategories) {
    for (const q of cat.questions) {
      if (!q.isActive) continue;
      for (const opt of q.options) {
        optionById.set(opt.id, opt);
        if (opt.numericScore !== null) {
          const existing = questionBounds.get(q.id);
          if (!existing) {
            questionBounds.set(q.id, { min: opt.numericScore, max: opt.numericScore });
          } else {
            existing.min = Math.min(existing.min, opt.numericScore);
            existing.max = Math.max(existing.max, opt.numericScore);
          }
        }
      }
    }
  }

  const eligibleCandidates = candidates.filter(
    (c) =>
      c.userId !== selfProfile.userId &&
      c.status === 'active' &&
      c.profileCompleted &&
      c.questionnaireCompleted &&
      c.isAvailable &&
      c.isDiscoverable &&
      !blockedIds.has(c.userId) &&
      (!strictOppositeUserType || c.userType !== selfProfile.userType)
  );

  const results: MatchSummary[] = [];

  for (const candidate of eligibleCandidates) {
    const candAnswers = answersByUserId.get(candidate.userId) || {};
    const categoryScores: CategoryScoreBreakdown[] = [];
    const candidateStrengths: { score: number; text: string }[] = [];
    const candidateDiffs: { score: number; text: string }[] = [];
    const sharedInterests: string[] = [];
    const lifestyleHighlights: string[] = [];

    const highlightSlugs = ['chronotype', 'cleanliness_level', 'household_atmosphere', 'pets_comfort'];
    for (const cat of activeCategories) {
      for (const q of cat.questions) {
        if (!q.isActive || !highlightSlugs.includes(q.slug)) continue;
        const optIds = candAnswers[q.id]?.selectedOptionIds || [];
        if (optIds.length > 0) {
          const opt = optionById.get(optIds[0]);
          if (opt) {
            if (q.slug === 'chronotype') {
              lifestyleHighlights.push(
                opt.value === 'early_bird'
                  ? 'Early riser'
                  : opt.value === 'night_owl'
                  ? 'Night owl'
                  : 'Flexible schedule'
              );
            } else if (q.slug === 'cleanliness_level') {
              lifestyleHighlights.push(
                opt.value === 'spotless'
                  ? 'Very tidy'
                  : opt.value === 'neat'
                  ? 'Neat & organized'
                  : 'Relaxed tidiness'
              );
            } else if (q.slug === 'household_atmosphere') {
              lifestyleHighlights.push(
                opt.value === 'very_quiet'
                  ? 'Quiet home'
                  : opt.value === 'calm_friendly'
                  ? 'Calm & friendly'
                  : 'Social home'
              );
            } else if (q.slug === 'pets_comfort') {
              lifestyleHighlights.push(opt.value === 'no_pets' ? 'Pet-free' : 'Pet-friendly');
            }
          }
        }
      }
    }

    const budgetCheck = computeBudgetCompatibility(
      selfProfile.minBudget,
      selfProfile.maxBudget,
      candidate.minBudget,
      candidate.maxBudget
    );
    const locationCheck = computeLocationCompatibility(
      selfProfile.preferredCity,
      selfProfile.preferredNeighborhood,
      candidate.preferredCity,
      candidate.preferredNeighborhood
    );
    const moveInCheck = computeMoveInCompatibility(selfProfile.moveInDate, candidate.moveInDate);
    const roomCheck = computeRoomArrangementCompatibility(
      selfProfile.roomArrangement,
      candidate.roomArrangement
    );
    const userTypeCheck = computeUserTypeCompatibility(selfProfile.userType, candidate.userType);

    if (userTypeCheck.strength) candidateStrengths.push({ score: userTypeCheck.score + 6, text: userTypeCheck.strength });
    if (userTypeCheck.conflict) candidateDiffs.push({ score: userTypeCheck.score - 6, text: userTypeCheck.conflict });
    if (budgetCheck.strength) candidateStrengths.push({ score: budgetCheck.score + 5, text: budgetCheck.strength });
    if (budgetCheck.conflict) candidateDiffs.push({ score: budgetCheck.score - 5, text: budgetCheck.conflict });
    if (locationCheck.strength) candidateStrengths.push({ score: locationCheck.score + 4, text: locationCheck.strength });
    if (locationCheck.conflict) candidateDiffs.push({ score: locationCheck.score - 4, text: locationCheck.conflict });
    if (moveInCheck.strength) candidateStrengths.push({ score: moveInCheck.score, text: moveInCheck.strength });
    if (moveInCheck.conflict) candidateDiffs.push({ score: moveInCheck.score, text: moveInCheck.conflict });
    if (roomCheck.strength) candidateStrengths.push({ score: roomCheck.score, text: roomCheck.strength });
    if (roomCheck.conflict) candidateDiffs.push({ score: roomCheck.score, text: roomCheck.conflict });

    let weightedSum = 0;
    let activeWeightSum = 0;

    for (const cat of activeCategories) {
      const comparableScores: number[] = [];
      if (cat.slug === 'accommodation_prefs') {
        comparableScores.push(
          budgetCheck.score,
          locationCheck.score,
          moveInCheck.score,
          roomCheck.score,
          userTypeCheck.score
        );
      }

      let answeredCount = 0;
      let totalComparableCount = cat.slug === 'accommodation_prefs' ? 5 : 0;

      for (const q of cat.questions) {
        if (!q.isActive || q.matchRule === 'info' || q.questionType === 'text') continue;
        totalComparableCount += 1;

        const aIds = selfAnswers[q.id]?.selectedOptionIds || [];
        const bIds = candAnswers[q.id]?.selectedOptionIds || [];
        if (aIds.length === 0 || bIds.length === 0) continue;

        answeredCount += 1;
        let qScore = 75;

        if (q.matchRule === 'overlap' || q.questionType === 'multi_select') {
          const setA = new Set(aIds);
          const overlapIds = bIds.filter((id) => setA.has(id));
          const unionSize = new Set([...aIds, ...bIds]).size;
          const jaccard = unionSize > 0 ? overlapIds.length / unionSize : 0;
          qScore = Math.round(45 + jaccard * 55);

          if (q.slug === 'shared_interests') {
            for (const id of overlapIds) {
              const opt = optionById.get(id);
              if (opt) sharedInterests.push(opt.label);
            }
          }
        } else {
          const optA = optionById.get(aIds[0]);
          const optB = optionById.get(bIds[0]);
          if (optA && optB) {
            if (optA.id === optB.id) {
              qScore = 100;
            } else if (
              q.matchRule === 'ordinal' &&
              optA.numericScore !== null &&
              optB.numericScore !== null
            ) {
              const bounds = questionBounds.get(q.id) || { min: 1, max: 5 };
              const range = Math.max(1, bounds.max - bounds.min);
              const diff = Math.abs(optA.numericScore - optB.numericScore);
              qScore = Math.max(10, Math.round(100 * (1 - diff / range)));
            } else if (q.matchRule === 'exact') {
              if (optA.numericScore !== null && optB.numericScore !== null) {
                const diff = Math.abs(optA.numericScore - optB.numericScore);
                qScore = diff <= 0.6 ? 75 : diff <= 1.1 ? 50 : 25;
              } else {
                qScore = 35;
              }
            }
          }
        }

        comparableScores.push(qScore);
        if (qScore >= 85 && q.strengthLabel) {
          candidateStrengths.push({ score: qScore, text: `${q.strengthLabel}.` });
        } else if (qScore <= 55 && q.conflictLabel) {
          candidateDiffs.push({ score: qScore, text: `${q.conflictLabel}.` });
        }
      }

      if (comparableScores.length > 0 && cat.weightPercent > 0) {
        const avgCatScore = Math.round(
          comparableScores.reduce((s, v) => s + v, 0) / comparableScores.length
        );
        categoryScores.push({
          categoryId: cat.id,
          categorySlug: cat.slug,
          categoryName: cat.name,
          weightPercent: cat.weightPercent,
          score: avgCatScore,
          answeredCount: cat.slug === 'accommodation_prefs' ? answeredCount + 5 : answeredCount,
          totalComparableCount,
        });
        weightedSum += avgCatScore * cat.weightPercent;
        activeWeightSum += cat.weightPercent;
      }
    }

    const overallScore = activeWeightSum > 0 ? Math.round(weightedSum / activeWeightSum) : 50;
    const matchLabel = getMatchLabel(overallScore);

    const uniqueStrengths: string[] = [];
    for (const item of candidateStrengths.sort((a, b) => b.score - a.score)) {
      if (!uniqueStrengths.includes(item.text)) uniqueStrengths.push(item.text);
      if (uniqueStrengths.length >= 5) break;
    }
    if (uniqueStrengths.length === 0) {
      uniqueStrengths.push('Both have completed detailed lifestyle profiles for transparent communication.');
    }

    const uniqueDiffs: string[] = [];
    for (const item of candidateDiffs.sort((a, b) => a.score - b.score)) {
      if (!uniqueDiffs.includes(item.text)) uniqueDiffs.push(item.text);
      if (uniqueDiffs.length >= 4) break;
    }

    const connInfo = connectionsByOtherId.get(candidate.userId);

    results.push({
      candidateUserId: candidate.userId,
      displayName: candidate.displayName,
      avatarUrl: candidate.avatarUrl || null,
      bio: candidate.visibilityShowBio ? candidate.bio : null,
      age: candidate.visibilityShowAge && candidate.age > 0 ? candidate.age : null,
      occupation: candidate.visibilityShowOccupation ? candidate.occupation : null,
      currentCity: candidate.visibilityShowCity ? candidate.currentCity : null,
      preferredLocation:
        candidate.preferredLocation ||
        `${candidate.preferredCity}${candidate.preferredNeighborhood ? ` — ${candidate.preferredNeighborhood}` : ''}`,
      languages: candidate.languages,
      lifestyleIntro: candidate.lifestyleIntro,
      userType: candidate.userType,
      minBudget: candidate.minBudget,
      maxBudget: candidate.maxBudget,
      moveInDate: candidate.moveInDate,
      roomArrangement: candidate.roomArrangement,
      specificRequirements: candidate.specificRequirements,
      roomRentShare: candidate.roomRentShare,
      electricityRate: candidate.electricityRate,
      waterFee: candidate.waterFee,
      otherSharedCosts: candidate.otherSharedCosts,
      roomDescription: candidate.roomDescription,
      roomPhotos: candidate.roomPhotos,
      overallScore,
      matchLabel,
      categoryScores,
      strengths: uniqueStrengths,
      differences: uniqueDiffs,
      sharedInterests: sharedInterests.slice(0, 6),
      lifestyleHighlights: lifestyleHighlights.slice(0, 4),
      isFavorited: favoriteSet.has(candidate.userId),
      isPremium: false,
      isBoosted: false,
      isVerified: false,
      connectionStatus: connInfo ? connInfo.status : 'none',
      connectionId: connInfo ? connInfo.id : null,
      connectionDirection: connInfo ? connInfo.direction : null,
      conversationId: connInfo ? connInfo.conversationId : null,
    });
  }

  return results.sort((a, b) => b.overallScore - a.overallScore);
}
