import { z } from 'zod';

export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'suspended' | 'deactivated';
export type RoomArrangement = 'private' | 'shared' | 'flexible';
export type RoommateUserType = 'seeking_room' | 'has_room';
export type QuestionType = 'single_select' | 'multi_select' | 'text' | 'scale';
export type MatchRule = 'exact' | 'ordinal' | 'overlap' | 'complementary' | 'info';
export type ConnectionStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';
export type ReportStatus = 'open' | 'reviewed' | 'resolved' | 'dismissed';

export const BANGKOK_CITY = 'Bangkok';
export const BANGKOK_COUNTRY_LABEL = 'Bangkok, Thailand';
export const BANGKOK_AREAS = [
  'Sukhumvit / Asok',
  'Thonglor / Ekkamai',
  'Ari / Phaya Thai',
  'Sathorn / Silom',
  'Rama 9 / Ratchada',
  'Samyan / Siam / Chula',
  'On Nut / Phra Khanong',
  'Lat Phrao / Chatuchak',
  'Huai Khwang / Sutthisan',
  'Bang Na / Udom Suk',
  'Victory Monument / Ratchathewi',
  'Bang Sue / Tao Poon',
  'Pin Klao / Thonburi',
  'Ramkhamhaeng / ABAC',
  'Rangsit / Don Mueang',
] as const;

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
}

export interface ProfileData {
  id: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  age: number | null;
  occupation: string;
  currentCity: string;
  preferredLocation: string;
  languages: string[];
  lifestyleIntro: string;
  isAvailable: boolean;
  profileCompleted: boolean;
  questionnaireCompleted: boolean;
  visibilityShowAge: boolean;
  visibilityShowOccupation: boolean;
  visibilityShowCity: boolean;
  visibilityShowBio: boolean;
  visibilityIsDiscoverable: boolean;
  notificationMatches: boolean;
  notificationRequests: boolean;
  notificationMessages: boolean;
  updatedAt: string;
}

export interface RoomPreferencesData {
  id: string;
  userId: string;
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
  updatedAt: string;
}

export interface QuestionOptionItem {
  id: string;
  questionId: string;
  value: string;
  label: string;
  numericScore: number | null;
  displayOrder: number;
  isActive: boolean;
}

export interface QuestionItem {
  id: string;
  categoryId: string;
  slug: string;
  promptText: string;
  helpText: string;
  questionType: QuestionType;
  isRequired: boolean;
  isActive: boolean;
  displayOrder: number;
  matchRule: MatchRule;
  strengthLabel: string;
  conflictLabel: string;
  options: QuestionOptionItem[];
}

export interface QuestionCategoryItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  weightPercent: number;
  displayOrder: number;
  isActive: boolean;
  questions: QuestionItem[];
}

export interface UserAnswerItem {
  questionId: string;
  selectedOptionIds: string[];
  textAnswer: string;
  updatedAt?: string;
}

export interface CategoryScoreBreakdown {
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  weightPercent: number;
  score: number;
  answeredCount: number;
  totalComparableCount: number;
}

export interface MatchSummary {
  candidateUserId: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  age: number | null;
  occupation: string | null;
  currentCity: string | null;
  preferredLocation: string;
  languages: string[];
  lifestyleIntro: string;
  userType: RoommateUserType;
  minBudget: number;
  maxBudget: number;
  moveInDate: string;
  roomArrangement: RoomArrangement;
  specificRequirements: string;
  roomRentShare: number;
  electricityRate: string;
  waterFee: string;
  otherSharedCosts: string;
  roomDescription: string;
  roomPhotos: string[];
  overallScore: number;
  matchLabel: 'Excellent Match' | 'Great Match' | 'Good Match' | 'Potential Match';
  categoryScores: CategoryScoreBreakdown[];
  strengths: string[];
  differences: string[];
  sharedInterests: string[];
  lifestyleHighlights: string[];
  isFavorited: boolean;
  isPremium: boolean;
  /** True while the member's weekly Premium boost is running. */
  isBoosted: boolean;
  /** Member confirmed their phone number by SMS code. */
  isVerified: boolean;
  connectionStatus: ConnectionStatus | 'none';
  connectionId: string | null;
  connectionDirection: 'sent' | 'received' | null;
  conversationId: string | null;
}

export interface ProfileViewer {
  viewerId: string;
  viewerName: string;
  viewCount: number;
  lastViewedAt: string;
}

export interface ConnectionRequestView {
  id: string;
  senderId: string;
  receiverId: string;
  status: ConnectionStatus;
  introMessage: string;
  /** Sent as a Premium Super request. */
  isSuper: boolean;
  createdAt: string;
  updatedAt: string;
  direction: 'sent' | 'received';
  otherUser: {
    userId: string;
    displayName: string;
    avatarUrl: string | null;
    preferredLocation: string;
    occupation: string | null;
    overallScore: number | null;
    matchLabel: string | null;
  };
  conversationId: string | null;
}

export interface ConversationSummary {
  id: string;
  connectionRequestId: string;
  otherUser: {
    userId: string;
    displayName: string;
    avatarUrl: string | null;
    preferredLocation: string;
  };
  lastMessage: {
    id: string;
    senderId: string;
    content: string;
    createdAt: string;
  } | null;
  unreadCount: number;
  updatedAt: string;
}

export interface ChatMessageItem {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  content: string;
  createdAt: string;
  pending?: boolean;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  linkPath: string;
  isRead: boolean;
  createdAt: string;
}

export interface DashboardSummary {
  profileCompletionPercent: number;
  questionnaireCompletionPercent: number;
  answeredRequiredCount: number;
  totalRequiredCount: number;
  totalMatches: number;
  visibleMatches: number;
  averageCompatibility: number;
  pendingReceivedRequests: number;
  favoritesCount: number;
  unreadMessagesCount: number;
  topMatches: MatchSummary[];
  recentRequests: ConnectionRequestView[];
  savedProfiles: MatchSummary[];
}

// Zod validation schemas shared between client and server
export const registerSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long'),
  displayName: z
    .string()
    .trim()
    .min(2, 'Display name must be at least 2 characters')
    .max(60, 'Display name is too long'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(2, 'Display name is required').max(60),
  bio: z.string().trim().max(500).default(''),
  age: z.union([z.number().int().min(18).max(99), z.null()]).optional(),
  occupation: z.string().trim().max(80).default(''),
  currentCity: z.string().trim().max(80).default(''),
  preferredLocation: z.string().trim().min(2, 'Preferred location is required').max(100),
  languages: z.array(z.string().trim().min(1).max(40)).max(10).default(['English']),
  lifestyleIntro: z.string().trim().max(600).default(''),
  isAvailable: z.boolean().default(true),
  visibilityShowAge: z.boolean().default(true),
  visibilityShowOccupation: z.boolean().default(true),
  visibilityShowCity: z.boolean().default(true),
  visibilityShowBio: z.boolean().default(true),
  visibilityIsDiscoverable: z.boolean().default(true),
  userType: z.enum(['seeking_room', 'has_room']).default('seeking_room'),
  minBudget: z.number().int().min(500).max(200000),
  maxBudget: z.number().int().min(500).max(300000),
  preferredCity: z.string().trim().min(2, 'Preferred city is required').max(80),
  preferredNeighborhood: z.string().trim().max(80).default(''),
  moveInDate: z.string().trim().min(4, 'Preferred move-in date is required').max(30),
  roomArrangement: z.enum(['private', 'shared', 'flexible']),
  specificRequirements: z.string().trim().max(400).default(''),
  roomRentShare: z.number().int().min(0).max(300000).default(0),
  electricityRate: z.string().trim().max(120).default(''),
  waterFee: z.string().trim().max(120).default(''),
  otherSharedCosts: z.string().trim().max(240).default(''),
  roomDescription: z.string().trim().max(600).default(''),
  roomPhotos: z.array(z.string()).max(4).default([]),
}).refine((data) => data.maxBudget >= data.minBudget, {
  message: 'Maximum budget must be greater than or equal to minimum budget',
  path: ['maxBudget'],
});

export const saveAnswersSchema = z.object({
  answers: z.array(
    z.object({
      questionId: z.string().min(1),
      selectedOptionIds: z.array(z.string()).max(20).default([]),
      textAnswer: z.string().max(500).default(''),
    })
  ),
  markCompleted: z.boolean().optional(),
});

export const connectionRequestSchema = z.object({
  receiverId: z.string().min(1),
  introMessage: z.string().trim().max(400).default(''),
});

export const messageCreateSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty').max(2000),
});

export const reportCreateSchema = z.object({
  reportedUserId: z.string().min(1),
  reason: z.string().trim().min(3).max(100),
  details: z.string().trim().max(1000).default(''),
});
