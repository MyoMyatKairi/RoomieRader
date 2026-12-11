import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bookmark,
  ClipboardList,
  Compass,
  Crown,
  LayoutDashboard,
  LogOut,
  Menu,
  Ellipsis,
  MessageSquare,
  Moon,
  Settings,
  Shield,
  Sun,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { Avatar, Button } from '../ui/primitives.tsx';
import { ThemeSwitcher } from './ThemeSwitcher.tsx';
import { Logo } from '../common/Logo.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useTheme } from '../../context/ThemeContext.tsx';
import { usePremium } from '../../context/PremiumContext.tsx';
import {
  fetchComputedMatches,
  markAllNotificationsRead,
  subscribeNotifications,
} from '../../services/firestoreService.ts';
import { fetchSavedSearches, fetchSkips, raiseSavedSearchAlerts } from '../../services/discoverService.ts';
import { formatTimestamp } from '../../lib/utils.ts';
import type { NotificationItem } from '@shared/types.ts';

interface WorkspaceLayoutProps {
  currentRoute: string;
  onNavigate: (path: string) => void;
  title: string;
  children: React.ReactNode;
}

export function WorkspaceLayout({
  currentRoute,
  onNavigate,
  title,
  children,
}: WorkspaceLayoutProps) {
  const { user, profile, authReady, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { isPremium } = usePremium();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    if (!authReady || !user) return;
    const unsub = subscribeNotifications(user.id, setNotifications);
    return unsub;
  }, [authReady, user]);

  // Premium: check saved searches once each time the app opens and raise bell alerts.
  useEffect(() => {
    if (!authReady || !user || !isPremium) return;
    const key = `saved-search-check-${user.id}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    (async () => {
      const searches = await fetchSavedSearches(user.id);
      if (searches.length === 0) return;
      const [matches, skips] = await Promise.all([fetchComputedMatches(user.id), fetchSkips(user.id)]);
      await raiseSavedSearchAlerts(user.id, searches, matches, new Set(skips.map((x) => x.targetUserId)));
    })().catch((err) => console.warn('Saved search check failed:', err));
  }, [authReady, user?.id, isPremium]);

  const notifRef = useRef<HTMLDivElement>(null);

  // Close the notification panel on outside click/tap or Escape.
  useEffect(() => {
    if (!notifOpen) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!notifRef.current?.contains(e.target as Node)) setNotifOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [notifOpen]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleMarkAllRead = async () => {
    if (!user) return;
    try {
      await markAllNotificationsRead(user.id);
    } catch {
      // ignore
    }
  };

  const navItems = [
    { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { path: '/discover', label: 'Discover Roommates', icon: Compass },
    { path: '/favorites', label: 'Favorites', icon: Bookmark },
    { path: '/connections', label: 'Connections', icon: Users },
    { path: '/messages', label: 'Messages', icon: MessageSquare },
    { path: '/profile', label: 'My Profile', icon: UserCircle },
    { path: '/questionnaire', label: 'My Questionnaire', icon: ClipboardList },
    { path: '/premium', label: isPremium ? 'Premium' : 'Upgrade to Premium', icon: Crown },
    { path: '/settings', label: 'Settings', icon: Settings },
  ];

  if (user?.role === 'admin') {
    // Administrators have no plan, so there is nothing to upgrade.
    navItems.splice(navItems.findIndex((item) => item.path === '/premium'), 1);
    navItems.push({ path: '/admin', label: 'Admin Dashboard', icon: Shield });
  }

  const handleNav = (path: string) => {
    setMobileOpen(false);
    setNotifOpen(false);
    onNavigate(path);
  };

  const handleLogout = async () => {
    await logout();
    onNavigate('/');
  };

  const isActive = (path: string) =>
    currentRoute === path || (path === '/discover' && currentRoute.startsWith('/matches/'));

  const needsOnboarding =
    (!profile?.profileCompleted || !profile?.questionnaireCompleted) &&
    currentRoute !== '/onboarding';

  const tabItems = [
    { path: '/dashboard', short: 'Home', icon: LayoutDashboard },
    { path: '/discover', short: 'Discover', icon: Compass },
    { path: '/favorites', short: 'Saved', icon: Bookmark },
    { path: '/messages', short: 'Messages', icon: MessageSquare },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-rose-200/70 px-5 dark:border-border-dark">
        <button
          type="button"
          onClick={() => handleNav('/dashboard')}
          className="inline-flex items-center gap-2 font-display text-lg font-semibold tracking-tight text-stone-950 dark:text-rose-50 whitespace-nowrap cursor-pointer"
        >
          <Logo className="h-6 w-6 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>RoomieRader</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-stone-500 hover:bg-rose-50 dark:text-rose-200/70 dark:hover:bg-hover-dark lg:hidden cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            currentRoute === item.path ||
            (item.path === '/discover' && currentRoute.startsWith('/matches/'));
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => handleNav(item.path)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-[15px] font-medium transition-colors cursor-pointer lg:py-2.5 lg:text-sm ${
                active
                  ? 'bg-rose-500/12 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                  : 'text-stone-600 hover:bg-rose-50/80 hover:text-stone-950 dark:text-rose-200/70 dark:hover:bg-hover-dark dark:hover:text-rose-50'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2 border-t border-rose-200/70 px-4 py-3 dark:border-border-dark sm:hidden">
        <ThemeSwitcher direction="up" align="left" />
        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-rose-200/80 bg-white/80 px-3 text-xs font-medium text-stone-700 dark:border-border-strong-dark dark:bg-card-dark dark:text-rose-100 cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>
      </div>

      <div className="border-t border-rose-200/70 p-4 dark:border-border-dark">
        <div className="flex items-center gap-3">
          <Avatar src={profile?.avatarUrl} name={profile?.displayName || 'User'} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-stone-900 dark:text-rose-50">
              {profile?.displayName || 'Member'}
            </p>
            <p className="truncate text-xs text-stone-500 dark:text-rose-200/60">
              {user?.role === 'admin' ? 'Administrator' : isPremium ? 'Premium member' : 'Free plan'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-2 text-stone-500 hover:bg-rose-50 hover:text-rose-900 dark:text-rose-200/70 dark:hover:bg-hover-dark dark:hover:text-rose-50 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-canvas dark:bg-canvas-dark">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-rose-200/70 bg-white/95 dark:border-border-dark dark:bg-sidebar-dark">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-stone-950/50 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[82vw] flex-col bg-white dark:bg-sidebar-dark border-r border-rose-200/70 dark:border-border-dark">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-rose-200/70 bg-canvas/90 px-4 backdrop-blur-md dark:border-border-dark dark:bg-canvas-dark/90 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-2 text-stone-600 hover:bg-rose-50 dark:text-rose-200/70 dark:hover:bg-hover-dark lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-rose-400 dark:text-rose-300/50">RoomieRader /</span>
              <h1 className="truncate font-display text-base font-semibold text-stone-950 dark:text-rose-50">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <ThemeSwitcher />
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="hidden rounded-lg p-2.5 sm:block text-stone-600 hover:bg-rose-50 hover:text-rose-900 dark:text-rose-200/75 dark:hover:bg-hover-dark dark:hover:text-rose-50 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg px-2.5 text-stone-600 hover:bg-rose-50 hover:text-rose-900 dark:text-rose-200/75 dark:hover:bg-hover-dark dark:hover:text-rose-50 cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="fixed inset-x-3 top-[4.25rem] z-40 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 rounded-2xl border border-rose-200/80 bg-white shadow-lg dark:border-border-strong-dark dark:bg-card-dark">
                  <div className="flex items-center justify-between border-b border-rose-100 px-4 py-3 dark:border-border-dark">
                    <span className="text-xs font-semibold text-stone-900 dark:text-rose-50">
                      Notifications
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400 cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-rose-100/80 dark:divide-border-dark">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-stone-500 dark:text-rose-200/60">
                        No notifications yet.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleNav(n.linkPath || '/dashboard')}
                          className={`block w-full px-4 py-3 text-left transition-colors hover:bg-rose-50/70 dark:hover:bg-hover-dark cursor-pointer ${
                            !n.isRead ? 'bg-rose-50/60 dark:bg-rose-950/30' : ''
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="text-xs font-semibold text-stone-900 dark:text-rose-50">
                              {n.title}
                            </p>
                            <span className="font-mono text-[11px] tabular-nums text-stone-400 dark:text-rose-200/50">
                              {formatTimestamp(n.createdAt)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-stone-600 dark:text-rose-200/70 line-clamp-2">
                            {n.body}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {(!profile?.profileCompleted || !profile?.questionnaireCompleted) &&
              currentRoute !== '/onboarding' && (
                <Button size="sm" className="hidden sm:inline-flex" onClick={() => handleNav('/onboarding')}>
                  Finish Onboarding
                </Button>
              )}
          </div>
        </header>

        {needsOnboarding && (
          <button
            type="button"
            onClick={() => handleNav('/onboarding')}
            className="flex w-full items-center justify-between gap-3 bg-rose-600 px-4 py-2.5 text-left text-sm font-medium text-white sm:hidden cursor-pointer"
          >
            <span>Finish setting up to get better matches</span>
            <span aria-hidden="true">→</span>
          </button>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 pb-28 sm:px-6 sm:py-6 lg:px-8 lg:py-8 lg:pb-8">
          {children}
        </main>

        {/* Mobile bottom tab bar */}
        <nav
          aria-label="Primary"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-rose-200/70 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md dark:border-border-dark dark:bg-sidebar-dark/95 lg:hidden"
        >
          <ul className="mx-auto flex max-w-xl items-stretch justify-around px-1">
            {tabItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.path);
              return (
                <li key={item.path} className="flex-1">
                  <button
                    type="button"
                    onClick={() => handleNav(item.path)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-stone-500 dark:text-rose-200/60'
                    }`}
                  >
                    <Icon className={`h-5 w-5 ${active ? 'stroke-[2.4]' : ''}`} />
                    <span className="max-w-full truncate px-1">{item.short}</span>
                  </button>
                </li>
              );
            })}
            <li className="flex-1">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-stone-500 dark:text-rose-200/60 cursor-pointer"
              >
                <Ellipsis className="h-5 w-5" />
                <span>More</span>
              </button>
            </li>
          </ul>
        </nav>
      </div>
    </div>
  );
}
