import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext.tsx';
import { isActive, subscribeSubscription, type Subscription } from '../services/premiumService.ts';

interface PremiumContextValue {
  subscription: Subscription | null;
  /** True for paying members and for administrators. */
  isPremium: boolean;
  isAdmin: boolean;
  /** False until the plan is known, so screens don't flash the free view. */
  premiumReady: boolean;
}

const PremiumContext = createContext<PremiumContextValue>({
  subscription: null,
  isPremium: false,
  isAdmin: false,
  premiumReady: false,
});

export function PremiumProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [state, setState] = useState<{ uid: string; subscription: Subscription | null } | null>(null);
  const [, setExpiryTick] = useState(0);

  useEffect(() => {
    if (!user) return;
    return subscribeSubscription(user.id, (subscription) =>
      setState({ uid: user.id, subscription })
    );
  }, [user?.id]);

  const premiumReady = Boolean(user && state?.uid === user.id);
  const subscription = premiumReady ? state!.subscription : null;
  const isAdmin = user?.role === 'admin';
  const hasPaidPlan = isActive(subscription);
  const isPremium = isAdmin || hasPaidPlan;

  // Re-render at the moment Premium runs out while the app is open.
  useEffect(() => {
    if (!subscription || !hasPaidPlan) return;
    const wait = Math.min(subscription.expiresAt.getTime() - Date.now(), 2_000_000_000);
    const timer = window.setTimeout(() => setExpiryTick((n) => n + 1), wait + 500);
    return () => window.clearTimeout(timer);
  }, [subscription, hasPaidPlan]);

  return (
    <PremiumContext.Provider value={{ subscription, isPremium, isAdmin, premiumReady }}>
      {children}
    </PremiumContext.Provider>
  );
}

export const usePremium = () => useContext(PremiumContext);
