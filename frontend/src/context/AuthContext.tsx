import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleProvider } from '../services/firebase.ts';
import { bootstrapUserRecords, fetchProfileAndPrefs } from '../services/firestoreService.ts';
import type { AuthUser, ProfileData, RoomPreferencesData } from '@shared/types.ts';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  user: AuthUser | null;
  profile: ProfileData | null;
  roomPreferences: RoomPreferencesData | null;
  authReady: boolean;
  isAuthenticated: boolean;
  signInWithGoogle: () => Promise<{ profile: ProfileData }>;
  loginWithEmail: (email: string, password: string) => Promise<{ profile: ProfileData }>;
  registerWithEmail: (
    email: string,
    password: string,
    displayName: string
  ) => Promise<{ profile: ProfileData }>;
  resetPasswordEmail: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  setProfileState: (profile: ProfileData, prefs?: RoomPreferencesData) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [roomPreferences, setRoomPreferences] = useState<RoomPreferencesData | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const activeUidRef = useRef<string | null>(null);
  const pendingDisplayNameRef = useRef<string | undefined>(undefined);
  const inFlightHydrationRef = useRef<{
    uid: string;
    promise: Promise<{
      user: AuthUser;
      profile: ProfileData;
      roomPreferences: RoomPreferencesData;
    }>;
  } | null>(null);

  const hydrateFromFirebaseUser = useCallback(
    async (fbUser: FirebaseUser, displayNameOverride?: string) => {
      if (inFlightHydrationRef.current && inFlightHydrationRef.current.uid === fbUser.uid) {
        return inFlightHydrationRef.current.promise;
      }

      const nameOverride = displayNameOverride || pendingDisplayNameRef.current;
      const promise = bootstrapUserRecords(fbUser, nameOverride)
        .then((bootstrapped) => {
          activeUidRef.current = fbUser.uid;
          pendingDisplayNameRef.current = undefined;
          setFirebaseUser(fbUser);
          setUser(bootstrapped.user);
          setProfile(bootstrapped.profile);
          setRoomPreferences(bootstrapped.roomPreferences);
          return bootstrapped;
        })
        .finally(() => {
          if (inFlightHydrationRef.current?.uid === fbUser.uid) {
            inFlightHydrationRef.current = null;
          }
        });

      inFlightHydrationRef.current = { uid: fbUser.uid, promise };
      return promise;
    },
    []
  );

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (!fbUser) {
        activeUidRef.current = null;
        inFlightHydrationRef.current = null;
        setFirebaseUser(null);
        setUser(null);
        setProfile(null);
        setRoomPreferences(null);
        setAuthReady(true);
        return;
      }

      if (activeUidRef.current === fbUser.uid) {
        setFirebaseUser(fbUser);
        setAuthReady(true);
        return;
      }

      try {
        await hydrateFromFirebaseUser(fbUser);
      } catch (err) {
        console.error('Failed to hydrate user session from Firestore:', err);
      } finally {
        if (active) setAuthReady(true);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [hydrateFromFirebaseUser]);

  const signInWithGoogle = useCallback(async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    const bootstrapped = await hydrateFromFirebaseUser(cred.user);
    setAuthReady(true);
    return { profile: bootstrapped.profile };
  }, [hydrateFromFirebaseUser]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const bootstrapped = await hydrateFromFirebaseUser(cred.user);
      setAuthReady(true);
      return { profile: bootstrapped.profile };
    },
    [hydrateFromFirebaseUser]
  );

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      const trimmedName = displayName.trim();
      pendingDisplayNameRef.current = trimmedName || undefined;
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (trimmedName) {
          await updateProfile(cred.user, { displayName: trimmedName });
        }
        const bootstrapped = await hydrateFromFirebaseUser(cred.user, trimmedName || undefined);
        setAuthReady(true);
        return { profile: bootstrapped.profile };
      } catch (err) {
        pendingDisplayNameRef.current = undefined;
        throw err;
      }
    },
    [hydrateFromFirebaseUser]
  );

  const resetPasswordEmail = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const refreshMe = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) return;
    const { profile: nextProfile, roomPreferences: nextPrefs } = await fetchProfileAndPrefs(fbUser.uid);
    setProfile(nextProfile);
    setRoomPreferences(nextPrefs);
  }, []);

  const logout = useCallback(async () => {
    activeUidRef.current = null;
    await signOut(auth);
    setFirebaseUser(null);
    setUser(null);
    setProfile(null);
    setRoomPreferences(null);
  }, []);

  const setProfileState = useCallback((nextProfile: ProfileData, nextPrefs?: RoomPreferencesData) => {
    setProfile(nextProfile);
    if (nextPrefs) setRoomPreferences(nextPrefs);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        user,
        profile,
        roomPreferences,
        authReady,
        isAuthenticated: Boolean(authReady && user && firebaseUser),
        signInWithGoogle,
        loginWithEmail,
        registerWithEmail,
        resetPasswordEmail,
        logout,
        refreshMe,
        setProfileState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
