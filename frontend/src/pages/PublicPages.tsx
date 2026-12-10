import React, { useState } from 'react';
import { ArrowRight, Check, Menu, Moon, X, ShieldCheck, SlidersHorizontal, Sun, Users } from 'lucide-react';
import { Button, Card, ScoreBar, ScrollTabs } from '../components/ui/primitives.tsx';
import { Logo } from '../components/common/Logo.tsx';
import { ThemeSwitcher } from '../components/layout/ThemeSwitcher.tsx';
import { COLOR_THEMES, useTheme } from '../context/ThemeContext.tsx';
import { SEED_CATEGORIES, SEED_COMMUNITY_PROFILES } from '../data/seedData.ts';

const HERO_IMAGE = '/src/assets/images/hero_shared_apartment_1796360650668.jpg';

const TOTAL_SEED_QUESTIONS = SEED_CATEGORIES.reduce((sum, cat) => sum + cat.questions.length, 0);

export function PublicHeader({
  currentRoute,
  onNavigate,
  isAuthenticated,
}: {
  currentRoute: string;
  onNavigate: (path: string) => void;
  isAuthenticated: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const links = [
    { path: '/how-it-works', label: 'How It Works' },
    { path: '/about', label: 'About' },
    { path: '/privacy', label: 'Privacy' },
    {
      path: isAuthenticated ? '/dashboard' : '/login',
      label: isAuthenticated ? 'Dashboard' : 'Sign In',
    },
  ];
  const go = (path: string) => {
    setMenuOpen(false);
    onNavigate(path);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-rose-200/70 bg-canvas/90 backdrop-blur-md dark:border-border-dark dark:bg-canvas-dark/90">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 md:gap-8">
        <button
          type="button"
          onClick={() => go('/')}
          className="inline-flex items-center gap-2 font-display text-lg font-semibold tracking-tight text-stone-950 dark:text-rose-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Logo className="h-6 w-6 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>RoomieRader</span>
        </button>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-stone-600 dark:text-rose-200/70">
          {links.map((l) => (
            <button
              key={l.label}
              type="button"
              onClick={() => go(l.path)}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-rose-700 dark:hover:text-rose-200 cursor-pointer ${
                currentRoute === l.path ? 'text-rose-700 dark:text-rose-300' : ''
              }`}
            >
              {l.label}
            </button>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <Button size="sm" onClick={() => go(isAuthenticated ? '/dashboard' : '/register')}>
            {isAuthenticated ? 'Open Workspace' : 'Get Started'}
          </Button>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-stone-700 hover:bg-rose-50 dark:text-rose-100 dark:hover:bg-hover-dark md:hidden cursor-pointer"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="border-t border-rose-200/70 bg-canvas px-4 pb-5 pt-2 dark:border-border-dark dark:bg-canvas-dark md:hidden">
          <nav className="flex flex-col">
            {links.map((l) => (
              <button
                key={l.label}
                type="button"
                onClick={() => go(l.path)}
                className={`flex min-h-12 items-center rounded-xl px-3 text-left text-base font-medium cursor-pointer ${
                  currentRoute === l.path
                    ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    : 'text-stone-700 hover:bg-rose-50 dark:text-rose-100/85 dark:hover:bg-hover-dark'
                }`}
              >
                {l.label}
              </button>
            ))}
          </nav>
          <div className="mt-3 flex items-center gap-2 px-1">
            <ThemeSwitcher align="left" />
          </div>
        </div>
      )}
    </header>
  );
}

export function PublicFooter({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <footer className="border-t border-rose-200/70 dark:border-border-dark bg-white/80 dark:bg-input-dark">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-stone-950 dark:text-rose-50">
            <Logo className="h-5 w-5 text-rose-600 dark:text-rose-400" />
            <span>RoomieRader</span>
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
            Better roommates start with better matches.
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
            Developed by kairi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs text-stone-600 dark:text-rose-200/70">
          <button type="button" onClick={() => onNavigate('/how-it-works')} className="hover:text-rose-700 dark:hover:text-rose-200 cursor-pointer">
            How It Works
          </button>
          <button type="button" onClick={() => onNavigate('/about')} className="hover:text-rose-700 dark:hover:text-rose-200 cursor-pointer">
            About Us
          </button>
          <button type="button" onClick={() => onNavigate('/privacy')} className="hover:text-rose-700 dark:hover:text-rose-200 cursor-pointer">
            Privacy Policy
          </button>
          <button type="button" onClick={() => onNavigate('/terms')} className="hover:text-rose-700 dark:hover:text-rose-200 cursor-pointer">
            Terms & Conditions
          </button>
          <ThemeSwitcher direction="up" />
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-1.5 text-stone-600 hover:text-rose-700 dark:text-rose-200/70 dark:hover:text-rose-200 cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
        </div>
      </div>
    </footer>
  );
}

export function LandingPage({
  onNavigate,
  isAuthenticated,
}: {
  onNavigate: (path: string) => void;
  isAuthenticated: boolean;
}) {
  const { colorTheme, setColorTheme } = useTheme();
  const [heroError, setHeroError] = useState(false);

  const categories = [...SEED_CATEGORIES].sort((a, b) => b.weightPercent - a.weightPercent);
  const overview = {
    questionCount: TOTAL_SEED_QUESTIONS,
    activeProfiles: SEED_COMMUNITY_PROFILES.length,
  };

  return (
    <div className="min-h-screen flex flex-col">
      <main className="flex-1">
        {/* Hero Split Section */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-14 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 items-stretch gap-12 lg:grid-cols-12">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-xs font-medium tracking-wide text-rose-600 dark:text-rose-400">
                Roommate matching in Bangkok
              </p>
              <h1 className="mt-4 font-display text-balance text-4xl font-semibold tracking-tight text-stone-950 dark:text-rose-50 sm:text-5xl lg:text-[3.25rem] lg:leading-[1.08]">
                Better Roommates Start with Better Matches.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-stone-600 dark:text-rose-200/75">
                Stop guessing from vague room listings. RoomieRader compares sleep schedules,
                cleanliness habits, work-from-home needs, and monthly budgets, then shows you where
                you match and where you might clash.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Button
                  size="lg"
                  onClick={() => onNavigate(isAuthenticated ? '/dashboard' : '/register')}
                >
                  {isAuthenticated ? 'Go to My Matches' : 'Start Your Questionnaire'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => onNavigate('/how-it-works')}
                >
                  See How Scoring Works
                </Button>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-stone-500 dark:text-rose-200/60">
                <span className="tabular-nums font-mono text-stone-700 dark:text-rose-100">
                  {overview?.questionCount || 32} structured questions
                </span>
                <span aria-hidden="true">·</span>
                <span>6 weighted lifestyle categories</span>
                <span aria-hidden="true">·</span>
                <span>Private messaging after mutual consent</span>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-stone-500 dark:text-rose-200/65 mr-1">
                  Color theme:
                </span>
                <ScrollTabs
                  activeKey={colorTheme}
                  role="radiogroup"
                  aria-label="Choose color theme"
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200/80 bg-white/80 p-1 dark:border-border-strong-dark dark:bg-card-dark"
                >
                  {COLOR_THEMES.map((option) => {
                    const active = colorTheme === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setColorTheme(option.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          active
                            ? 'bg-rose-50 text-rose-800 shadow-xs dark:bg-rose-950/60 dark:text-rose-100'
                            : 'text-stone-600 hover:text-stone-950 dark:text-rose-200/70 dark:hover:text-rose-50'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: option.swatch }}
                        />
                        <span>{option.name}</span>
                      </button>
                    );
                  })}
                </ScrollTabs>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[320px] overflow-hidden rounded-3xl border border-rose-200/80 dark:border-border-strong-dark bg-rose-50 dark:bg-subtle-dark [box-shadow:var(--theme-hero-shadow)]">
                {!heroError ? (
                  <img
                    src={HERO_IMAGE}
                    alt="Sunlit modern shared apartment living room with roommates at oak dining table"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroError(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center p-8 text-center text-sm text-stone-500 dark:text-rose-200/60">
                    Calm, compatible shared living starts with transparent expectations.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-width 4-column quantitative proof strip below hero split */}
          <div className="mt-14 grid grid-cols-2 gap-6 border-y border-rose-200/75 py-8 dark:border-border-dark md:grid-cols-4">
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums text-stone-950 dark:text-rose-50">
                6 Categories
              </p>
              <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
                Weighted 100% transparently across daily living
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums text-stone-950 dark:text-rose-50">
                0–100 Score
              </p>
              <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
                Normalized per category with plain-English reasons
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums text-stone-950 dark:text-rose-50">
                {overview?.activeProfiles ?? 10}+ Active
              </p>
              <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
                Verified questionnaire-complete profiles in Bangkok
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums text-stone-950 dark:text-rose-50">
                Consent First
              </p>
              <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
                Direct chat unlocks only after mutual connection
              </p>
            </div>
          </div>
        </section>

        {/* Mechanism Section: Weighted Compatibility Breakdown */}
        <section className="border-t border-rose-200/70 bg-white/85 py-20 dark:border-border-dark dark:bg-sidebar-dark">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-balance text-2xl font-semibold tracking-tight text-stone-950 dark:text-rose-50 sm:text-3xl">
                Transparent compatibility grounded in your answers
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-stone-600 dark:text-rose-200/70">
                Every score is an estimate calculated directly from your stated preferences—never
                an opaque black box. Unanswered optional questions are cleanly excluded so your
                score stays fair.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
              <div className="lg:col-span-7 divide-y divide-rose-200/70 border-y border-rose-200/70 dark:divide-border-dark dark:border-border-dark">
                {categories.map((cat, idx) => (
                  <div key={cat.slug} className="flex items-start justify-between gap-6 py-4">
                    <div>
                      <p className="text-sm font-semibold text-stone-900 dark:text-rose-50">
                        0{idx + 1}. {cat.name}
                      </p>
                      <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
                        {cat.description}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-rose-600 dark:text-rose-400 shrink-0">
                      {cat.weightPercent}%
                    </span>
                  </div>
                ))}
              </div>

              {/* Example Match Explanation Preview */}
              <div className="lg:col-span-5">
                <Card className="p-6">
                  <div className="flex items-baseline justify-between gap-4">
                    <div>
                      <p className="text-xs text-stone-500 dark:text-rose-200/60">Sample Compatibility Report</p>
                      <h3 className="mt-1 font-display text-lg font-semibold text-stone-900 dark:text-rose-50">
                        Maya Lin
                      </h3>
                      <p className="text-xs text-stone-500 dark:text-rose-200/60">
                        Bangkok · ฿8,500–฿12,000/mo · Has a Room · Private Room
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                        92%
                      </p>
                      <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                        Excellent Match
                      </p>
                    </div>
                  </div>
                  <ScoreBar score={92} className="mt-4" />

                  <div className="mt-6 space-y-4">
                    <div>
                      <p className="text-xs font-semibold text-stone-900 dark:text-rose-50">
                        Why you match
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs text-stone-600 dark:text-rose-200/70">
                        <li className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500 dark:text-rose-400" />
                          <span>Both prefer a neat, organized living space and no overnight dishes.</span>
                        </li>
                        <li className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500 dark:text-rose-400" />
                          <span>Similar weekday wake-up schedules and calm household atmosphere.</span>
                        </li>
                        <li className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500 dark:text-rose-400" />
                          <span>Monthly accommodation budgets and move-in timing overlap cleanly.</span>
                        </li>
                      </ul>
                    </div>

                    <div className="border-t border-rose-100 pt-4 dark:border-border-dark">
                      <p className="text-xs font-semibold text-stone-900 dark:text-rose-50">
                        Things to discuss
                      </p>
                      <p className="mt-1.5 text-xs text-stone-500 dark:text-rose-200/60">
                        One works hybrid while the other works fully remote—worth confirming shared desk expectations.
                      </p>
                    </div>
                  </div>
                </Card>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works 3-Step Strip */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 py-20">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-stone-950 dark:text-rose-50 sm:text-3xl">
            Three deliberate steps to a calmer home
          </h2>
          <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3">
            <div className="space-y-3 border-t border-rose-200/80 pt-6 dark:border-border-dark">
              <SlidersHorizontal className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              <h3 className="font-display text-base font-semibold text-stone-900 dark:text-rose-50">
                01. Complete your profile & questionnaire
              </h3>
              <p className="text-sm leading-relaxed text-stone-600 dark:text-rose-200/70">
                Share your routines, cleanliness habits, guest boundaries, budget, and privacy
                settings. Save progress across steps and update anytime.
              </p>
            </div>
            <div className="space-y-3 border-t border-rose-200/80 pt-6 dark:border-border-dark">
              <Users className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              <h3 className="font-display text-base font-semibold text-stone-900 dark:text-rose-50">
                02. Review ranked matches & breakdowns
              </h3>
              <p className="text-sm leading-relaxed text-stone-600 dark:text-rose-200/70">
                Filter by Bangkok neighborhood, THB budget, move-in window, and lifestyle. Inspect
                every category score, shared strength, and potential difference before reaching out.
              </p>
            </div>
            <div className="space-y-3 border-t border-rose-200/80 pt-6 dark:border-border-dark">
              <ShieldCheck className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              <h3 className="font-display text-base font-semibold text-stone-900 dark:text-rose-50">
                03. Connect & chat with mutual consent
              </h3>
              <p className="text-sm leading-relaxed text-stone-600 dark:text-rose-200/70">
                Send an introductory connection request. Real-time private messaging unlocks only
                when both people accept—never exposing contact info prematurely.
              </p>
            </div>
          </div>

          <div className="mt-14 flex flex-col items-start justify-between gap-6 rounded-3xl border border-rose-200/80 bg-gradient-to-br from-white via-rose-50/50 to-pink-50/40 p-8 dark:border-border-strong-dark dark:from-card-dark dark:via-subtle-dark dark:to-card-dark md:flex-row md:items-center">
            <div>
              <h3 className="font-display text-xl font-semibold text-stone-950 dark:text-rose-50">
                Ready to meet roommates who share your rhythm?
              </h3>
              <p className="mt-1 text-sm text-stone-600 dark:text-rose-200/70">
                Create your RoomieRader account in under a minute and complete the guided onboarding questionnaire.
              </p>
            </div>
            <Button size="lg" onClick={() => onNavigate(isAuthenticated ? '/dashboard' : '/register')}>
              {isAuthenticated ? 'Open Dashboard' : 'Create Free Account'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </section>
      </main>
    </div>
  );
}

export function StaticContentPage({
  page,
  onNavigate,
}: {
  page: 'about' | 'how-it-works' | 'privacy' | 'terms';
  onNavigate: (path: string) => void;
}) {
  const content: Record<
    typeof page,
    { title: string; subtitle: string; sections: { heading: string; body: string }[] }
  > = {
    about: {
      title: 'About RoomieRader',
      subtitle: 'Built for people who care more about who they live with than just square footage.',
      sections: [
        {
          heading: 'Why we built a questionnaire-first platform',
          body: 'Traditional classifieds optimize for bedroom photos and leave daily compatibility to chance. Most roommate friction comes from unspoken differences in sleep hours, cleanliness standards, shared expenses, and guests. RoomieRader surfaces those details before you ever sign a lease.',
        },
        {
          heading: 'Honest, preference-based compatibility',
          body: 'Our matching scores are deterministic estimates derived directly from the answers you and other members provide across six weighted lifestyle domains. We never claim scores are scientifically guaranteed—we treat them as a structured starting point for honest conversation.',
        },
        {
          heading: 'Privacy and mutual consent by design',
          body: 'You control which personal fields appear on your public profile, you can pause discoverability at any time, and private conversations only open after both members accept a connection request.',
        },
      ],
    },
    'how-it-works': {
      title: 'How RoomieRader Works',
      subtitle: 'From guided onboarding to transparent weighted scoring and real-time messaging.',
      sections: [
        {
          heading: '01. Profile & Accommodation Requirements',
          body: 'Start by choosing whether you are looking for a room or already have a room to share in Bangkok, plus your THB budget or shared rent, electricity and water costs, move-in date, and a short introduction.',
        },
        {
          heading: '02. Multi-Step Lifestyle Questionnaire',
          body: 'Answer structured single-select, multi-select, and optional written questions across Lifestyle (20%), Cleanliness (20%), Social Preferences (15%), Work & Study (10%), Food & Shared Living (10%), and Accommodation (25%). Your answers save progressively so you can pause or edit anytime.',
        },
        {
          heading: '03. Weighted Scoring & Plain-Language Explanations',
          body: 'Each category is normalized from 0 to 100. Unanswered optional questions are excluded from that category’s denominator so incomplete optional answers never unfairly penalize your score. Scores are labeled Excellent (90–100%), Great (80–89%), Good (70–79%), or Potential (<70%), paired with clear strengths and topics to discuss.',
        },
        {
          heading: '04. Mutual Connection & Private Messaging',
          body: 'Save promising roommates to Favorites or send a connection request with a personal note. Once accepted, a private real-time chat room opens exclusively for the two participants.',
        },
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      subtitle: 'Clear control over what you share and who can reach you.',
      sections: [
        {
          heading: 'Information You Control',
          body: 'Your account email and credentials are never shown to other users. Within My Profile and Settings, you independently toggle public visibility for your age, occupation, current city, biography, and overall discoverability.',
        },
        {
          heading: 'Questionnaire & Matching Data',
          body: 'Questionnaire responses are used strictly to compute roommate compatibility scores and matching explanations for eligible users. Blocked or deactivated users are immediately excluded from discovery and messaging.',
        },
        {
          heading: 'Account Deletion & Data Control',
          body: 'You can update your answers, change your password, block users, report misconduct, or permanently delete your account and associated records directly from Account Settings.',
        },
      ],
    },
    terms: {
      title: 'Terms & Conditions',
      subtitle: 'Community standards for respectful, safe roommate discovery.',
      sections: [
        {
          heading: 'Respectful Community Conduct',
          body: 'Members must provide accurate lifestyle and accommodation preferences, respect other users’ boundaries, and refrain from harassment, discrimination, or commercial solicitation.',
        },
        {
          heading: 'Nature of Compatibility Estimates',
          body: 'Compatibility percentages and match labels are preference-based estimates calculated from self-reported questionnaire data. RoomieRader does not conduct background checks or guarantee tenancy outcomes—always meet safely and review lease terms independently.',
        },
        {
          heading: 'Moderation & Safety',
          body: 'Users can report suspicious profiles or block other members at any time. Platform administrators review submitted reports and may suspend accounts that violate these terms.',
        },
      ],
    },
  };

  const doc = content[page];

  return (
    <main className="mx-auto max-w-3xl px-4 sm:px-6 py-12 sm:py-16">
      <h1 className="font-display text-3xl font-semibold tracking-tight text-stone-950 dark:text-rose-50 sm:text-4xl">
        {doc.title}
      </h1>
      <p className="mt-3 text-base text-stone-600 dark:text-rose-200/70">{doc.subtitle}</p>

      <div className="mt-10 divide-y divide-rose-200/70 border-t border-rose-200/70 dark:divide-border-dark dark:border-border-dark">
        {doc.sections.map((s) => (
          <section key={s.heading} className="py-7">
            <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-rose-50">
              {s.heading}
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-stone-600 dark:text-rose-200/70">
              {s.body}
            </p>
          </section>
        ))}
      </div>

      <div className="mt-8">
        <Button variant="outline" onClick={() => onNavigate('/')}>
          Back to Home
        </Button>
      </div>
    </main>
  );
}
