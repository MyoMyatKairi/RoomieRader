import React, { useCallback, useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '../context/AuthContext.tsx';
import { ThemeProvider } from '../context/ThemeContext.tsx';
import { PremiumProvider } from '../context/PremiumContext.tsx';
import { PremiumPage } from '../pages/PremiumPage.tsx';
import { ErrorBoundary } from '../components/common/ErrorBoundary.tsx';
import { WorkspaceLayout } from '../components/layout/WorkspaceLayout.tsx';
import { Skeleton } from '../components/ui/primitives.tsx';
import {
  LandingPage,
  PublicFooter,
  PublicHeader,
  StaticContentPage,
} from '../pages/PublicPages.tsx';
import { LoginPage, RegisterPage } from '../pages/AuthPages.tsx';
import { OnboardingPage } from '../pages/OnboardingPage.tsx';
import { DashboardPage } from '../pages/DashboardPage.tsx';
import { ProfilePage } from '../pages/ProfilePage.tsx';
import { SharedSpacePage } from '../pages/SharedSpacePage.tsx';
import { QuestionnairePage } from '../pages/QuestionnairePage.tsx';
import { DiscoverPage } from '../pages/DiscoverPage.tsx';
import { MatchDetailPage } from '../pages/MatchDetailPage.tsx';
import { ConnectionsPage, FavoritesPage } from '../pages/FavoritesAndConnectionsPages.tsx';
import { MessagesPage } from '../pages/MessagesPage.tsx';
import { SettingsPage } from '../pages/SettingsPage.tsx';
import { AdminPage } from '../pages/AdminPage.tsx';

function parseLocation() {
  return {
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
  };
}

const PUBLIC_PATHS = new Set([
  '/',
  '/about',
  '/how-it-works',
  '/privacy',
  '/terms',
  '/login',
  '/register',
]);

function AppRouter() {
  const { authReady, isAuthenticated, profile } = useAuth();
  const [loc, setLoc] = useState(parseLocation);

  const navigate = useCallback((to: string) => {
    const url = new URL(to, window.location.origin);
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
    setLoc({ pathname: url.pathname, search: url.search });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPop = () => setLoc(parseLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Protected route guard: wait until Firebase Auth initializes before redirecting
  useEffect(() => {
    if (!authReady) return;
    if (!isAuthenticated && !PUBLIC_PATHS.has(loc.pathname)) {
      navigate('/login');
    }
  }, [authReady, isAuthenticated, loc.pathname, navigate]);

  const path = loc.pathname;
  const searchParams = new URLSearchParams(loc.search);

  // Public pages
  if (PUBLIC_PATHS.has(path)) {
    return (
      <div className="min-h-screen flex flex-col bg-canvas dark:bg-canvas-dark">
        <PublicHeader
          currentRoute={path}
          onNavigate={navigate}
          isAuthenticated={isAuthenticated}
        />
        <div className="flex-1">
          {path === '/' && (
            <LandingPage onNavigate={navigate} isAuthenticated={isAuthenticated} />
          )}
          {path === '/about' && <StaticContentPage page="about" onNavigate={navigate} />}
          {path === '/how-it-works' && (
            <StaticContentPage page="how-it-works" onNavigate={navigate} />
          )}
          {path === '/privacy' && <StaticContentPage page="privacy" onNavigate={navigate} />}
          {path === '/terms' && <StaticContentPage page="terms" onNavigate={navigate} />}
          {path === '/login' && <LoginPage onNavigate={navigate} />}
          {path === '/register' && <RegisterPage onNavigate={navigate} />}
        </div>
        <PublicFooter onNavigate={navigate} />
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas dark:bg-canvas-dark p-6">
        <div className="w-full max-w-md space-y-4">
          <Skeleton className="h-8 w-44 mx-auto" />
          <Skeleton className="h-36 w-full" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  // Match detail dynamic route
  if (path.startsWith('/matches/')) {
    const candidateUserId = path.slice('/matches/'.length);
    return (
      <WorkspaceLayout currentRoute={path} onNavigate={navigate} title="Match Compatibility">
        <MatchDetailPage candidateUserId={candidateUserId} onNavigate={navigate} />
      </WorkspaceLayout>
    );
  }

  // Shared move-in space dynamic route
  if (path.startsWith('/spaces/')) {
    const connectionId = path.slice('/spaces/'.length);
    return (
      <WorkspaceLayout currentRoute="/connections" onNavigate={navigate} title="Shared Space">
        <SharedSpacePage connectionId={connectionId} onNavigate={navigate} />
      </WorkspaceLayout>
    );
  }

  const routeMap: Record<string, { title: string; element: React.ReactNode }> = {
    '/onboarding': {
      title: 'Onboarding Setup',
      element: <OnboardingPage onNavigate={navigate} />,
    },
    '/dashboard': {
      title: 'Dashboard',
      element: <DashboardPage onNavigate={navigate} />,
    },
    '/discover': {
      title: 'Discover Roommates',
      element: <DiscoverPage onNavigate={navigate} />,
    },
    '/favorites': {
      title: 'Favorites',
      element: <FavoritesPage onNavigate={navigate} />,
    },
    '/connections': {
      title: 'Connections',
      element: <ConnectionsPage onNavigate={navigate} />,
    },
    '/messages': {
      title: 'Messages',
      element: (
        <MessagesPage
          initialConversationId={searchParams.get('conversation')}
          onNavigate={navigate}
        />
      ),
    },
    '/profile': {
      title: 'My Profile',
      element: <ProfilePage />,
    },
    '/questionnaire': {
      title: 'My Questionnaire',
      element: (
        <QuestionnairePage
          onCompleted={() => {
            if (profile?.profileCompleted) {
              navigate('/discover');
            }
          }}
        />
      ),
    },
    '/premium': {
      title: 'Premium',
      element: <PremiumPage />,
    },
    '/settings': {
      title: 'Settings',
      element: <SettingsPage onNavigate={navigate} />,
    },
    '/admin': {
      title: 'Admin Dashboard',
      element: <AdminPage onNavigate={navigate} />,
    },
  };

  const matched = routeMap[path] || routeMap['/dashboard'];

  return (
    <WorkspaceLayout currentRoute={path} onNavigate={navigate} title={matched.title}>
      {matched.element}
    </WorkspaceLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <PremiumProvider>
            <AppRouter />
          </PremiumProvider>
          <Toaster position="bottom-right" richColors />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
