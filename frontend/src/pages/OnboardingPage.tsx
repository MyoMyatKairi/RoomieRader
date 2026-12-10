import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ProfilePage } from './ProfilePage.tsx';
import { QuestionnairePage } from './QuestionnairePage.tsx';

export function OnboardingPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { profile } = useAuth();
  const [phase, setPhase] = useState<'profile' | 'questionnaire'>(
    profile?.profileCompleted ? 'questionnaire' : 'profile'
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-rose-200/70 pb-6 dark:border-border-dark sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
            RoomieRader Guided Onboarding
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-stone-950 dark:text-rose-50">
            {phase === 'profile'
              ? 'Step 1: Set up your profile & accommodation essentials'
              : 'Step 2: Complete your compatibility questionnaire'}
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-rose-200/70">
            Personalized roommate recommendations unlock immediately once both steps are complete.
          </p>
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPhase('profile')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              phase === 'profile'
                ? 'bg-rose-600 text-white dark:bg-rose-500 dark:text-white'
                : 'border border-rose-200/80 bg-white text-stone-700 hover:bg-rose-50 dark:border-border-strong-dark dark:bg-card-dark dark:text-rose-100'
            }`}
          >
            {profile?.profileCompleted && <Check className="h-3.5 w-3.5 text-rose-300" />}
            <span>1. Profile</span>
          </button>
          <button
            type="button"
            onClick={() => setPhase('questionnaire')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              phase === 'questionnaire'
                ? 'bg-rose-600 text-white dark:bg-rose-500 dark:text-white'
                : 'border border-rose-200/80 bg-white text-stone-700 hover:bg-rose-50 dark:border-border-strong-dark dark:bg-card-dark dark:text-rose-100'
            }`}
          >
            {profile?.questionnaireCompleted && <Check className="h-3.5 w-3.5 text-rose-300" />}
            <span>2. Questionnaire</span>
          </button>
        </div>
      </div>

      {phase === 'profile' ? (
        <ProfilePage
          onboardingMode
          onSaved={() => {
            setPhase('questionnaire');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      ) : (
        <QuestionnairePage
          onboardingMode
          onCompleted={() => {
            onNavigate('/discover');
          }}
        />
      )}
    </div>
  );
}
