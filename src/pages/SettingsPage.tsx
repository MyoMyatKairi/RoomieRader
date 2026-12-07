import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Bell, Check, Moon, Palette, Shield, Sun, Trash2, UserX } from 'lucide-react';
import { Button, Card, Input, Modal } from '../components/ui/primitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { COLOR_THEMES, useTheme } from '../context/ThemeContext.tsx';
import {
  deleteOwnAccountRecords,
  fetchBlockedUsers,
  saveNotificationPreferences,
  unblockTargetUser,
} from '../lib/firestoreService.ts';

interface BlockedUser {
  userId: string;
  displayName: string;
  createdAt: string;
}

export function SettingsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user, profile, refreshMe, logout } = useAuth();
  const { theme, setTheme, colorTheme, setColorTheme } = useTheme();

  const [notifMatches, setNotifMatches] = useState(profile?.notificationMatches ?? true);
  const [notifRequests, setNotifRequests] = useState(profile?.notificationRequests ?? true);
  const [notifMessages, setNotifMessages] = useState(profile?.notificationMessages ?? true);
  const [savingNotifs, setSavingNotifs] = useState(false);

  const [blocks, setBlocks] = useState<BlockedUser[]>([]);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!user) return;
    fetchBlockedUsers(user.id)
      .then(setBlocks)
      .catch(() => {});
  }, [user]);

  const handleSaveNotifications = async () => {
    if (!user) return;
    setSavingNotifs(true);
    try {
      await saveNotificationPreferences(user.id, {
        notificationMatches: notifMatches,
        notificationRequests: notifRequests,
        notificationMessages: notifMessages,
      });
      await refreshMe();
      toast.success('Notification preferences updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save preferences');
    } finally {
      setSavingNotifs(false);
    }
  };

  const handleUnblock = async (targetUserId: string) => {
    if (!user) return;
    try {
      await unblockTargetUser(user.id, targetUserId);
      setBlocks((prev) => prev.filter((b) => b.userId !== targetUserId));
      toast.success('User unblocked.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to unblock user');
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteText !== 'DELETE' || !user) return;
    setDeleting(true);
    try {
      await deleteOwnAccountRecords(user.id);
      toast.success('Your profile and questionnaire data have been permanently deleted.');
      await logout();
      onNavigate('/');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete account');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-stone-950 dark:text-rose-50">
          Account & Privacy Settings
        </h2>
        <p className="mt-1 text-sm text-stone-600 dark:text-rose-200/70">
          Signed in via Google as{' '}
          <span className="font-medium text-stone-900 dark:text-rose-100">{user?.email}</span>.
          Your email is stored privately in Firestore and never shown on public roommate cards.
        </p>
      </div>

      {/* Appearance & Color Theme */}
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
              Appearance & Color Theme
            </h3>
          </div>
          <div className="inline-flex items-center gap-1 rounded-xl border border-rose-200/80 bg-rose-50/70 p-1 dark:border-border-strong-dark dark:bg-subtle-dark">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                theme === 'light'
                  ? 'bg-white text-rose-700 shadow-xs dark:bg-hover-dark dark:text-rose-100'
                  : 'text-stone-600 hover:text-stone-950 dark:text-rose-200/70 dark:hover:text-rose-50'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                theme === 'dark'
                  ? 'bg-white text-rose-700 shadow-xs dark:bg-hover-dark dark:text-rose-100'
                  : 'text-stone-600 hover:text-stone-950 dark:text-rose-200/70 dark:hover:text-rose-50'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Dark
            </button>
          </div>
        </div>
        <p className="mt-1.5 text-xs text-stone-500 dark:text-rose-200/65">
          Choose your preferred RoomieRader color palette. Your selection is saved automatically.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {COLOR_THEMES.map((option) => {
            const active = colorTheme === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setColorTheme(option.id)}
                className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                  active
                    ? 'border-rose-500 bg-rose-50/70 dark:border-rose-400 dark:bg-rose-950/40'
                    : 'border-rose-200/80 hover:border-rose-300 hover:bg-rose-50/40 dark:border-border-strong-dark dark:hover:bg-hover-dark'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/10 dark:border-white/15"
                  style={{ backgroundColor: option.tint }}
                >
                  <span
                    className="h-4 w-4 rounded-full"
                    style={{ backgroundColor: option.swatch }}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-stone-950 dark:text-rose-50">
                    {option.name}
                  </span>
                  <span className="block truncate text-xs text-stone-500 dark:text-rose-200/65">
                    {option.subtitle}
                  </span>
                </span>
                {active && (
                  <Check className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                )}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Notification Preferences */}
      <Card className="p-6">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-rose-600 dark:text-rose-400" />
          <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
            Notification Preferences
          </h3>
        </div>
        <div className="mt-4 space-y-3">
          {[
            {
              label: 'New high-compatibility roommate matches',
              checked: notifMatches,
              onChange: setNotifMatches,
            },
            {
              label: 'Incoming connection requests and acceptances',
              checked: notifRequests,
              onChange: setNotifRequests,
            },
            {
              label: 'New private messages',
              checked: notifMessages,
              onChange: setNotifMessages,
            },
          ].map((item) => (
            <label
              key={item.label}
              className="flex items-center justify-between gap-4 rounded-xl border border-rose-200/80 px-4 py-3 text-sm text-stone-700 hover:bg-rose-50/40 transition-colors dark:border-border-strong-dark dark:text-rose-100/85 dark:hover:bg-hover-dark/60 cursor-pointer"
            >
              <span>{item.label}</span>
              <input
                type="checkbox"
                checked={item.checked}
                onChange={(e) => item.onChange(e.target.checked)}
                className="h-4 w-4 accent-rose-600"
              />
            </label>
          ))}
        </div>
        <div className="mt-4 flex justify-end">
          <Button size="sm" disabled={savingNotifs} onClick={handleSaveNotifications}>
            {savingNotifs ? 'Saving...' : 'Save Preferences'}
          </Button>
        </div>
      </Card>

      {/* Blocked Users */}
      <Card className="p-6">
        <div className="flex items-center gap-2">
          <UserX className="h-4 w-4 text-rose-600 dark:text-rose-400" />
          <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
            Blocked Users
          </h3>
        </div>
        {blocks.length === 0 ? (
          <p className="mt-3 text-sm text-stone-500 dark:text-rose-200/60">
            You have not blocked any users.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-rose-100 dark:divide-border-dark">
            {blocks.map((b) => (
              <div key={b.userId} className="flex items-center justify-between py-3">
                <span className="text-sm font-medium text-stone-900 dark:text-rose-50">
                  {b.displayName}
                </span>
                <Button size="sm" variant="outline" onClick={() => handleUnblock(b.userId)}>
                  Unblock
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Administrator Role Info */}
      <Card className="p-6">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-rose-600 dark:text-rose-400" />
          <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
            Administrator Access
          </h3>
        </div>
        {user?.role === 'admin' ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-stone-600 dark:text-rose-200/70">
              Your verified account has administrator privileges in Firestore to configure questions,
              category weights, accounts, and moderation reports.
            </p>
            <Button size="sm" onClick={() => onNavigate('/admin')}>
              Open Admin Dashboard
            </Button>
          </div>
        ) : (
          <p className="mt-3 text-sm text-stone-600 dark:text-rose-200/70">
            Administrator roles are protected by Firebase Security Rules and can only be granted to
            verified accounts listed in the Firestore admins registry.
          </p>
        )}
      </Card>

      {/* Delete Account */}
      <Card className="p-6 border-red-200 dark:border-red-900/60">
        <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
          <Trash2 className="h-4 w-4" />
          <h3 className="font-display text-base font-semibold">Delete Account Data</h3>
        </div>
        <p className="mt-2 text-sm text-stone-600 dark:text-rose-200/70">
          Permanently remove your profile, accommodation preferences, questionnaire responses, and
          private account record from Firestore, then sign out.
        </p>
        <div className="mt-4">
          <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
            Delete My Data
          </Button>
        </div>
      </Card>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Confirm permanent data deletion"
        description="Type DELETE below to permanently remove your RoomieRader profile and questionnaire records."
      >
        <div className="space-y-4">
          <Input
            placeholder="Type DELETE"
            value={deleteText}
            onChange={(e) => setDeleteText(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deleteText !== 'DELETE' || deleting}
              onClick={handleDeleteAccount}
            >
              {deleting ? 'Deleting...' : 'Permanently Delete'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
