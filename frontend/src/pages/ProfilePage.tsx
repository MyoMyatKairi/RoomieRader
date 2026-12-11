import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Check,
  Droplets,
  Eye,
  Home,
  ImagePlus,
  MapPin,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wifi,
  Zap,
} from 'lucide-react';
import { Avatar, Button, Card, Input, Select, Skeleton, Textarea } from '../components/ui/primitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { VerifiedBadge } from '../components/premium/PhoneVerification.tsx';
import { fetchIsVerified } from '../services/verificationService.ts';
import { fetchProfileAndPrefs, saveAvatarUrl, saveProfileAndPrefs } from '../services/firestoreService.ts';
import { compressImageFile, isSafeImageUrl } from '../lib/utils.ts';
import {
  BANGKOK_AREAS,
  BANGKOK_CITY,
  BANGKOK_COUNTRY_LABEL,
  type RoomArrangement,
  type RoommateUserType,
} from '@shared/types.ts';

const CURATED_AVATARS = [
  { label: 'Portrait 1', url: '/src/assets/images/avatar_maya_lin_1796360652135.jpg' },
  { label: 'Portrait 2', url: '/src/assets/images/avatar_marcus_cole_1796360652788.jpg' },
  { label: 'Portrait 3', url: '/src/assets/images/avatar_elena_rostova_1796360654363.jpg' },
  { label: 'Portrait 4', url: '/src/assets/images/avatar_dev_patel_1796360654341.jpg' },
  { label: 'Portrait 5', url: '/src/assets/images/avatar_sofia_mendez_1796360655128.jpg' },
];

interface ProfilePageProps {
  onboardingMode?: boolean;
  onSaved?: () => void;
}

export function ProfilePage({ onboardingMode = false, onSaved }: ProfilePageProps) {
  const { user, firebaseUser, profile, setProfileState } = useAuth();
  const roomFileInputRef = useRef<HTMLInputElement | null>(null);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingAvatar, setUpdatingAvatar] = useState(false);
  const [uploadingRoomPhotos, setUploadingRoomPhotos] = useState(false);
  const [completionPercent, setCompletionPercent] = useState(0);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [phoneVerified, setPhoneVerified] = useState<boolean | null>(null);

  useEffect(() => {
    if (!user) return;
    fetchIsVerified(user.id)
      .then(setPhoneVerified)
      .catch(() => setPhoneVerified(null));
  }, [user?.id]);

  const [userType, setUserType] = useState<RoommateUserType>('seeking_room');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [age, setAge] = useState<string>('');
  const [occupation, setOccupation] = useState('');
  const [currentCity, setCurrentCity] = useState('');
  const [preferredLocation, setPreferredLocation] = useState('');
  const [languagesText, setLanguagesText] = useState('English, Thai');
  const [lifestyleIntro, setLifestyleIntro] = useState('');
  const [isAvailable, setIsAvailable] = useState(true);

  const [visibilityShowAge, setVisibilityShowAge] = useState(true);
  const [visibilityShowOccupation, setVisibilityShowOccupation] = useState(true);
  const [visibilityShowCity, setVisibilityShowCity] = useState(true);
  const [visibilityShowBio, setVisibilityShowBio] = useState(true);
  const [visibilityIsDiscoverable, setVisibilityIsDiscoverable] = useState(true);

  const [minBudget, setMinBudget] = useState('6000');
  const [maxBudget, setMaxBudget] = useState('12000');
  const [preferredCity, setPreferredCity] = useState('Bangkok');
  const [preferredNeighborhood, setPreferredNeighborhood] = useState('');
  const [moveInDate, setMoveInDate] = useState('2027-01-15');
  const [roomArrangement, setRoomArrangement] = useState<RoomArrangement>('private');
  const [specificRequirements, setSpecificRequirements] = useState('');

  // Room-owner shared fees & room photo gallery
  const [roomRentShare, setRoomRentShare] = useState('');
  const [electricityRate, setElectricityRate] = useState('');
  const [waterFee, setWaterFee] = useState('');
  const [otherSharedCosts, setOtherSharedCosts] = useState('');
  const [roomDescription, setRoomDescription] = useState('');
  const [roomPhotos, setRoomPhotos] = useState<string[]>([]);

  useEffect(() => {
    if (!user) return;
    fetchProfileAndPrefs(user.id)
      .then((res) => {
        const p = res.profile;
        const rp = res.roomPreferences;
        setAvatarUrl(p.avatarUrl);
        setDisplayName(p.displayName);
        setBio(p.bio);
        setAge(p.age !== null ? String(p.age) : '');
        setOccupation(p.occupation);
        setCurrentCity(p.currentCity && p.currentCity.toLowerCase().includes('bangkok') ? p.currentCity : BANGKOK_CITY);
        const matchedArea = BANGKOK_AREAS.find(
          (area) =>
            area.toLowerCase() === (rp.preferredNeighborhood || '').toLowerCase() ||
            (rp.preferredNeighborhood && area.toLowerCase().includes(rp.preferredNeighborhood.toLowerCase()))
        );
        const resolvedArea = matchedArea || BANGKOK_AREAS[0];
        setPreferredNeighborhood(resolvedArea);
        setPreferredLocation(`Bangkok — ${resolvedArea}`);
        setLanguagesText((p.languages || ['English', 'Thai']).join(', '));
        setLifestyleIntro(p.lifestyleIntro);
        setIsAvailable(p.isAvailable);
        setVisibilityShowAge(p.visibilityShowAge);
        setVisibilityShowOccupation(p.visibilityShowOccupation);
        setVisibilityShowCity(p.visibilityShowCity);
        setVisibilityShowBio(p.visibilityShowBio);
        setVisibilityIsDiscoverable(p.visibilityIsDiscoverable);

        setUserType(rp.userType || 'seeking_room');
        setMinBudget(String(rp.minBudget < 500 ? 6000 : rp.minBudget));
        setMaxBudget(String(rp.maxBudget < 500 ? 12000 : rp.maxBudget));
        setPreferredCity(BANGKOK_CITY);
        setMoveInDate(rp.moveInDate || '2027-01-15');
        setRoomArrangement(rp.roomArrangement);
        setSpecificRequirements(rp.specificRequirements || '');
        setRoomRentShare(rp.roomRentShare > 0 ? String(rp.roomRentShare) : '');
        setElectricityRate(rp.electricityRate || '');
        setWaterFee(rp.waterFee || '');
        setOtherSharedCosts(rp.otherSharedCosts || '');
        setRoomDescription(rp.roomDescription || '');
        setRoomPhotos(rp.roomPhotos || []);
        setCompletionPercent(res.completionPercent);
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Unable to load profile'))
      .finally(() => setLoading(false));
  }, [user]);

  const handleSelectAvatar = async (nextUrl: string) => {
    if (!user) return;
    setUpdatingAvatar(true);
    try {
      await saveAvatarUrl(user.id, nextUrl);
      const resolved = nextUrl || null;
      setAvatarUrl(resolved);
      if (profile) {
        setProfileState({ ...profile, avatarUrl: resolved });
      }
      toast.success('Profile photo updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update photo');
    } finally {
      setUpdatingAvatar(false);
    }
  };

  const handleUploadAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    setUpdatingAvatar(true);
    try {
      const compressed = await compressImageFile(file, 420, 0.78);
      if (compressed.length > 195000) {
        throw new Error('Selected photo is too large. Please pick a smaller image.');
      }
      await handleSelectAvatar(compressed);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to upload photo');
      setUpdatingAvatar(false);
    }
  };

  const handleRoomPhotosUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = 4 - roomPhotos.length;
    if (remainingSlots <= 0) {
      toast.error('You can upload up to 4 room photos. Remove one to add another.');
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    setUploadingRoomPhotos(true);
    try {
      const compressedList: string[] = [];
      for (const file of toProcess) {
        const compressed = await compressImageFile(file, 840, 0.7);
        compressedList.push(compressed);
      }
      setRoomPhotos((prev) => [...prev, ...compressedList].slice(0, 4));
      toast.success(
        `${compressedList.length} room ${compressedList.length === 1 ? 'photo' : 'photos'} added. Save your profile to publish.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to process room photo');
    } finally {
      setUploadingRoomPhotos(false);
    }
  };

  const handleRemoveRoomPhoto = (index: number) => {
    setRoomPhotos((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const minB = Number(minBudget);
    const maxB = Number(maxBudget);
    if (Number.isNaN(minB) || Number.isNaN(maxB) || maxB < minB) {
      toast.error('Maximum monthly budget must be greater than or equal to minimum budget.');
      return;
    }
    if (minB < 500 || maxB > 300000) {
      toast.error('Monthly budget must be between ฿500 and ฿300,000 THB.');
      return;
    }

    const rentShareNum = roomRentShare.trim() ? Number(roomRentShare) : 0;
    if (userType === 'has_room' && (Number.isNaN(rentShareNum) || rentShareNum < 0 || rentShareNum > 300000)) {
      toast.error('Please enter a valid monthly room rent share in THB.');
      return;
    }

    const languages = languagesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setSaving(true);
    try {
      const computedLocation = preferredNeighborhood.trim()
        ? `Bangkok — ${preferredNeighborhood.trim()}`
        : BANGKOK_COUNTRY_LABEL;

      const res = await saveProfileAndPrefs(user.id, {
        displayName: displayName.trim(),
        avatarUrl,
        bio: bio.trim(),
        age: age.trim() ? Number(age) : null,
        occupation: occupation.trim(),
        currentCity: BANGKOK_CITY,
        preferredLocation: computedLocation,
        languages: languages.length > 0 ? languages : ['English', 'Thai'],
        lifestyleIntro: lifestyleIntro.trim(),
        isAvailable,
        visibilityShowAge,
        visibilityShowOccupation,
        visibilityShowCity,
        visibilityShowBio,
        visibilityIsDiscoverable,
        userType,
        minBudget: minB,
        maxBudget: maxB,
        preferredCity: BANGKOK_CITY,
        preferredNeighborhood: preferredNeighborhood.trim(),
        moveInDate: moveInDate.trim(),
        roomArrangement,
        specificRequirements: specificRequirements.trim(),
        roomRentShare: userType === 'has_room' ? rentShareNum : 0,
        electricityRate: userType === 'has_room' ? electricityRate.trim() : '',
        waterFee: userType === 'has_room' ? waterFee.trim() : '',
        otherSharedCosts: userType === 'has_room' ? otherSharedCosts.trim() : '',
        roomDescription: userType === 'has_room' ? roomDescription.trim() : '',
        roomPhotos: userType === 'has_room' ? roomPhotos : [],
      });
      setProfileState(res.profile, res.roomPreferences);
      setCompletionPercent(res.completionPercent);
      toast.success(onboardingMode ? 'Profile saved! Now complete your questionnaire.' : 'Profile updated.');
      if (onSaved) onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {!onboardingMode && (
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-stone-950 dark:text-rose-50">
              My Profile & Accommodation Preferences
            </h2>
            <p className="mt-1 text-sm text-stone-600 dark:text-rose-200/70">
              Control what potential roommates see. Your email and private details are never exposed.
            </p>
          </div>
          <p className="font-mono text-xs font-medium tabular-nums text-stone-600 dark:text-rose-200/70">
            Profile completeness: <span className="text-rose-600 dark:text-rose-400">{completionPercent}%</span>
          </p>
        </div>
      )}

      {/* Step 1: User Type Selector */}
      <Card className="p-6">
        <h3 className="font-display text-base font-semibold text-stone-900 dark:text-rose-50">
          What are you looking for? *
        </h3>
        <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
          Choose whether you need to find a new room, or you already have a room and want a roommate to share room fees, electricity, and water bills.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-2">
          <button
            type="button"
            onClick={() => setUserType('seeking_room')}
            className={`flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all cursor-pointer ${
              userType === 'seeking_room'
                ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-500/20 dark:border-rose-400 dark:bg-rose-500/12'
                : 'border-rose-200/80 hover:border-rose-300 dark:border-border-strong-dark dark:hover:border-rose-800/70'
            }`}
          >
            <div
              className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                userType === 'seeking_room'
                  ? 'bg-rose-600 text-white dark:bg-rose-500'
                  : 'bg-rose-50 text-rose-700 dark:bg-hover-dark dark:text-rose-300'
              }`}
            >
              <Search className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-sm font-semibold text-stone-950 dark:text-rose-50">
                  Looking for a New Room
                </p>
                {userType === 'seeking_room' && (
                  <Check className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-stone-600 dark:text-rose-200/70">
                I need to find a room to move into, or team up with a roommate to rent a place together.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setUserType('has_room')}
            className={`flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all cursor-pointer ${
              userType === 'has_room'
                ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-500/20 dark:border-rose-400 dark:bg-rose-500/12'
                : 'border-rose-200/80 hover:border-rose-300 dark:border-border-strong-dark dark:hover:border-rose-800/70'
            }`}
          >
            <div
              className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                userType === 'has_room'
                  ? 'bg-rose-600 text-white dark:bg-rose-500'
                  : 'bg-rose-50 text-rose-700 dark:bg-hover-dark dark:text-rose-300'
              }`}
            >
              <Home className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-sm font-semibold text-stone-950 dark:text-rose-50">
                  Have a Room — Need a Roommate
                </p>
                {userType === 'has_room' && (
                  <Check className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-stone-600 dark:text-rose-200/70">
                I already have a room and want a roommate to share monthly room fees, electricity, water, and bills. Upload room photos below.
              </p>
            </div>
          </button>
        </div>
      </Card>

      {/* Conditional Room Photos & Shared Bills Section when userType === 'has_room' */}
      {userType === 'has_room' && (
        <Card className="p-6 border-rose-300/80 dark:border-rose-900/60">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
                Your Room Photos & Shared Cost Details
              </h3>
              <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
                Upload clear photos of the room and share how monthly rent, electricity, water, and Wi-Fi costs will be split in THB.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-rose-600 dark:text-rose-400 shrink-0">
              {roomPhotos.length} / 4 photos
            </span>
          </div>

          {/* Room Photo Uploader */}
          <div className="mt-5">
            <input
              ref={roomFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={handleRoomPhotosUpload}
            />

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {roomPhotos.map((photo, idx) => (
                <div
                  key={`${idx}-${photo.slice(0, 24)}`}
                  className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-rose-200/75 bg-rose-50 dark:border-border-dark dark:bg-subtle-dark"
                >
                  {isSafeImageUrl(photo) && (
                    <img
                      src={photo}
                      alt={`Room photo ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  )}
                  {idx === 0 && (
                    <span className="absolute left-2 top-2 rounded-md bg-stone-950/75 px-2 py-0.5 text-[10px] font-medium text-white">
                      Cover
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveRoomPhoto(idx)}
                    aria-label={`Remove room photo ${idx + 1}`}
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-stone-950/75 text-white transition-colors hover:bg-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}

              {roomPhotos.length < 4 && (
                <button
                  type="button"
                  disabled={uploadingRoomPhotos}
                  onClick={() => roomFileInputRef.current?.click()}
                  className="flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-rose-200 bg-rose-50/40 px-3 text-center text-xs font-medium text-stone-600 transition-colors hover:border-rose-500 hover:bg-rose-50 hover:text-rose-700 dark:border-border-strong-dark dark:bg-sidebar-dark dark:text-rose-200/70 dark:hover:border-rose-400 dark:hover:text-rose-300 cursor-pointer"
                >
                  <ImagePlus className="h-5 w-5" />
                  <span>{uploadingRoomPhotos ? 'Processing...' : 'Upload Room Photo'}</span>
                </button>
              )}
            </div>
            <p className="mt-2 text-[11px] text-stone-500 dark:text-rose-200/60">
              Supports JPG, PNG, or WebP (auto-optimized for fast loading). Up to 4 photos.
            </p>
          </div>

          {/* Shared Room Fees & Utility Costs */}
          <div className="mt-6 grid grid-cols-1 gap-4 border-t border-rose-100 pt-5 dark:border-border-dark md:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-stone-700 dark:text-rose-100">
                <Home className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400" />
                Roommate rent share (THB / month)
              </label>
              <Input
                type="number"
                min={0}
                max={300000}
                className="font-mono tabular-nums"
                value={roomRentShare}
                onChange={(e) => setRoomRentShare(e.target.value)}
                placeholder="e.g., 7500"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-stone-700 dark:text-rose-100">
                <Zap className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                Electricity cost sharing
              </label>
              <Input
                value={electricityRate}
                onChange={(e) => setElectricityRate(e.target.value)}
                placeholder="e.g., Split 50/50 (~฿4.5/unit government rate)"
                maxLength={120}
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-stone-700 dark:text-rose-100">
                <Droplets className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                Water bill sharing
              </label>
              <Input
                value={waterFee}
                onChange={(e) => setWaterFee(e.target.value)}
                placeholder="e.g., Split 50/50 (฿18/unit or ฿150/month flat)"
                maxLength={120}
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-stone-700 dark:text-rose-100">
                <Wifi className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400" />
                Wi-Fi & other shared bills
              </label>
              <Input
                value={otherSharedCosts}
                onChange={(e) => setOtherSharedCosts(e.target.value)}
                placeholder="e.g., Fiber Wi-Fi ฿300/person, shared cleaning supplies"
                maxLength={240}
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
                Room & condo description
              </label>
              <Textarea
                value={roomDescription}
                onChange={(e) => setRoomDescription(e.target.value)}
                placeholder="Describe the room size, furniture, air conditioning, washing machine, distance to BTS/MRT, deposit terms, etc."
                maxLength={600}
              />
            </div>
          </div>
        </Card>
      )}

      {/* Identity & Photo */}
      <Card className="p-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <div className="relative shrink-0">
            <Avatar src={avatarUrl} name={displayName || 'Member'} size="xl" />
          </div>
          <div className="flex-1">
            <h3 className="flex flex-wrap items-center gap-2 font-display text-base font-semibold text-stone-900 dark:text-rose-50">
              Profile Photo
              {phoneVerified && <VerifiedBadge />}
              {phoneVerified === false && !onboardingMode && (
                <a
                  href="/settings"
                  className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
                >
                  Verify your phone to get a badge
                </a>
              )}
            </h3>
            <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
              Upload your own photo, use your Google account photo, pick a studio portrait, or show initials.
            </p>
            <input
              ref={avatarFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleUploadAvatarFile}
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={updatingAvatar}
                onClick={() => avatarFileInputRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Photo
              </Button>
              {firebaseUser?.photoURL && (
                <Button
                  type="button"
                  variant={avatarUrl === firebaseUser.photoURL ? 'primary' : 'outline'}
                  size="sm"
                  disabled={updatingAvatar}
                  onClick={() => handleSelectAvatar(firebaseUser.photoURL || '')}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Use Google Photo
                </Button>
              )}
              <Button
                type="button"
                variant={!avatarUrl ? 'primary' : 'outline'}
                size="sm"
                disabled={updatingAvatar}
                onClick={() => handleSelectAvatar('')}
              >
                Use Initials
              </Button>
              <div className="flex items-center gap-1.5 pl-1">
                {CURATED_AVATARS.map((item) => (
                  <button
                    key={item.url}
                    type="button"
                    disabled={updatingAvatar}
                    onClick={() => handleSelectAvatar(item.url)}
                    title={item.label}
                    className={`h-8 w-8 overflow-hidden rounded-full border-2 transition-all cursor-pointer ${
                      avatarUrl === item.url
                        ? 'border-rose-500 ring-2 ring-rose-500/30'
                        : 'border-rose-200 hover:border-rose-400 dark:border-border-strong-dark'
                    }`}
                  >
                    <img
                      src={item.url}
                      alt={item.label}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-rose-100 pt-6 dark:border-border-dark md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Display name *
            </label>
            <Input
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Age (optional)
            </label>
            <Input
              type="number"
              min={18}
              max={99}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              placeholder="e.g., 26"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Occupation or study status
            </label>
            <Input
              value={occupation}
              onChange={(e) => setOccupation(e.target.value)}
              placeholder="e.g., Software Engineer, University Student"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Current location (Thailand only)
            </label>
            <div className="flex h-10 items-center gap-2 rounded-xl border border-rose-200/80 bg-rose-50/45 px-3 text-sm text-stone-700 dark:border-border-strong-dark dark:bg-subtle-dark dark:text-rose-100">
              <MapPin className="h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" />
              <span>{BANGKOK_COUNTRY_LABEL}</span>
            </div>
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Languages spoken (comma-separated)
            </label>
            <Input
              value={languagesText}
              onChange={(e) => setLanguagesText(e.target.value)}
              placeholder="English, Thai, Burmese, Mandarin"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Short biography
            </label>
            <Textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Introduce yourself in 2–3 sentences: what you do, what you enjoy, and what makes a home feel right."
              maxLength={500}
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Lifestyle introduction
            </label>
            <Textarea
              value={lifestyleIntro}
              onChange={(e) => setLifestyleIntro(e.target.value)}
              placeholder="Describe a typical weekday and weekend at home (sleep schedule, cooking, quiet hours, guests)."
              maxLength={600}
            />
          </div>
        </div>
      </Card>

      {/* Accommodation Essentials */}
      <Card className="p-6">
        <h3 className="font-display text-base font-semibold text-stone-900 dark:text-rose-50">
          Accommodation Requirements (THB)
        </h3>
        <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
          Used directly by the matching engine to align budget (THB), location, move-in timing, and bedroom arrangement.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              City / Location (Thailand only) *
            </label>
            <div className="flex h-10 items-center gap-2 rounded-xl border border-rose-200/80 bg-rose-50/45 px-3 text-sm font-medium text-stone-800 dark:border-border-strong-dark dark:bg-subtle-dark dark:text-rose-100">
              <MapPin className="h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" />
              <span>{BANGKOK_COUNTRY_LABEL}</span>
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              {userType === 'has_room' ? 'Bangkok area / BTS & MRT *' : 'Preferred Bangkok area / BTS & MRT *'}
            </label>
            <Select
              value={preferredNeighborhood}
              onChange={(e) => {
                setPreferredNeighborhood(e.target.value);
                setPreferredCity(BANGKOK_CITY);
                setPreferredLocation(`Bangkok — ${e.target.value}`);
              }}
            >
              {BANGKOK_AREAS.map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Minimum monthly budget (THB) *
            </label>
            <Input
              type="number"
              required
              min={500}
              max={200000}
              className="font-mono tabular-nums"
              value={minBudget}
              onChange={(e) => setMinBudget(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Maximum monthly budget (THB) *
            </label>
            <Input
              type="number"
              required
              min={500}
              max={300000}
              className="font-mono tabular-nums"
              value={maxBudget}
              onChange={(e) => setMaxBudget(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              {userType === 'has_room' ? 'Room available from *' : 'Preferred move-in date *'}
            </label>
            <Input
              type="date"
              required
              value={moveInDate}
              onChange={(e) => setMoveInDate(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Preferred room arrangement *
            </label>
            <Select
              value={roomArrangement}
              onChange={(e) => setRoomArrangement(e.target.value as RoomArrangement)}
            >
              <option value="private">Private bedroom</option>
              <option value="flexible">Flexible (private preferred)</option>
              <option value="shared">Shared bedroom</option>
            </Select>
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Specific accommodation requirements (optional)
            </label>
            <Input
              value={specificRequirements}
              onChange={(e) => setSpecificRequirements(e.target.value)}
              placeholder="e.g., Non-smoking, near BTS/MRT, washing machine, pet-friendly"
            />
          </div>
        </div>
      </Card>

      {/* Public Visibility & Privacy Controls */}
      <Card className="p-6">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-rose-600 dark:text-rose-400" />
          <h3 className="font-display text-base font-semibold text-stone-900 dark:text-rose-50">
            Profile Visibility & Availability
          </h3>
        </div>
        <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
          Choose which personal details appear on your public profile card.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[
            {
              label: 'Actively looking for a roommate',
              checked: isAvailable,
              onChange: setIsAvailable,
            },
            {
              label: 'Show my profile in Discover recommendations',
              checked: visibilityIsDiscoverable,
              onChange: setVisibilityIsDiscoverable,
            },
            {
              label: 'Display my age on public profile',
              checked: visibilityShowAge,
              onChange: setVisibilityShowAge,
            },
            {
              label: 'Display occupation / study status',
              checked: visibilityShowOccupation,
              onChange: setVisibilityShowOccupation,
            },
            {
              label: 'Display current city',
              checked: visibilityShowCity,
              onChange: setVisibilityShowCity,
            },
            {
              label: 'Display short biography',
              checked: visibilityShowBio,
              onChange: setVisibilityShowBio,
            },
          ].map((item) => (
            <label
              key={item.label}
              className="flex items-center justify-between gap-3 rounded-xl border border-rose-200/80 px-3.5 py-2.5 text-sm text-stone-700 dark:border-border-strong-dark dark:text-rose-100 cursor-pointer"
            >
              <span>{item.label}</span>
              <input
                type="checkbox"
                checked={item.checked}
                onChange={(e) => item.onChange(e.target.checked)}
                className="h-4 w-4 rounded border-rose-300 accent-rose-600"
              />
            </label>
          ))}
        </div>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={saving}>
          {onboardingMode ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
          {saving
            ? 'Saving...'
            : onboardingMode
            ? 'Save Profile & Continue to Questionnaire'
            : 'Save Profile Changes'}
        </Button>
      </div>
    </form>
  );
}
