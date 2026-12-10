import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Save } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  ScrollTabs,
  Select,
  Skeleton,
  Textarea,
} from '../components/ui/primitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { AdminPayments } from '../components/admin/AdminPayments.tsx';
import {
  fetchAllSubscriptions,
  grantPremium,
  isActive,
  revokePremium,
  subscribePendingPaymentCount,
  type Subscription,
} from '../services/premiumService.ts';
import {
  createAdminQuestion,
  fetchAdminDashboardData,
  moderateAdminReport,
  updateAdminCategoryWeights,
  updateAdminQuestion,
  updateAdminUserStatus,
} from '../services/firestoreService.ts';
import { formatFullDate, formatTimestamp } from '../lib/utils.ts';
import { PREMIUM_PLANS, type PlanId } from '@shared/plans.ts';
import type { MatchRule, QuestionCategoryItem, QuestionType } from '@shared/types.ts';

interface AdminOverview {
  totalUsers: number;
  completedProfiles: number;
  totalConnections: number;
  openReports: number;
  totalMessages: number;
  activeQuestions: number;
}

interface AdminUserRow {
  id: string;
  email: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended' | 'deactivated';
  createdAt: string;
  displayName: string;
  preferredLocation: string;
  profileCompleted: boolean;
  questionnaireCompleted: boolean;
}

interface AdminReportRow {
  id: string;
  reason: string;
  details: string;
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
  adminNotes: string;
  createdAt: string;
  reportedUserId: string;
  reporterName: string;
  reportedName: string;
  reportedUserStatus: string;
}

export function AdminPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user } = useAuth();
  const [tab, setTab] = useState<'overview' | 'questionnaire' | 'users' | 'reports' | 'payments'>('overview');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [subscriptions, setSubscriptions] = useState<Map<string, Subscription>>(new Map());
  const [grantFor, setGrantFor] = useState<AdminUserRow | null>(null);
  const [grantPlan, setGrantPlan] = useState<PlanId>('month');
  const [planBusy, setPlanBusy] = useState(false);
  const [pendingPayments, setPendingPayments] = useState(0);

  useEffect(() => {
    if (user?.role !== 'admin') return;
    return subscribePendingPaymentCount(setPendingPayments);
  }, [user?.role]);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [categories, setCategories] = useState<QuestionCategoryItem[]>([]);
  const [weightsDraft, setWeightsDraft] = useState<Record<string, number>>({});
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [reports, setReports] = useState<AdminReportRow[]>([]);

  const [savingWeights, setSavingWeights] = useState(false);

  // Create question modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [newHelp, setNewHelp] = useState('');
  const [newType, setNewType] = useState<QuestionType>('single_select');
  const [newRequired, setNewRequired] = useState(false);
  const [newRule, setNewRule] = useState<MatchRule>('ordinal');
  const [newStrength, setNewStrength] = useState('');
  const [newConflict, setNewConflict] = useState('');
  const [newOptionsText, setNewOptionsText] = useState('Strongly disagree\nNeutral\nStrongly agree');
  const [creatingQ, setCreatingQ] = useState(false);

  const loadAll = useCallback(async () => {
    if (user?.role !== 'admin') {
      setLoading(false);
      return;
    }
    try {
      setLoadError('');
      const [data, subs] = await Promise.all([
        fetchAdminDashboardData(),
        fetchAllSubscriptions().catch((err) => {
          toast.error(err instanceof Error ? err.message : 'Unable to load subscriptions');
          return new Map<string, Subscription>();
        }),
      ]);
      setSubscriptions(subs);
      setOverview(data.overview);
      setCategories(data.categories);
      const wMap: Record<string, number> = {};
      for (const c of data.categories) wMap[c.id] = c.weightPercent;
      setWeightsDraft(wMap);
      if (data.categories[0] && !newCategoryId) setNewCategoryId(data.categories[0].id);
      setUsers(data.users);
      setReports(data.reports);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load admin data';
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.role]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (user?.role !== 'admin') {
    return (
      <EmptyState
        title="Administrator access required"
        description="This page is only available to RoomieRader administrators."
        action={<Button onClick={() => onNavigate('/dashboard')}>Back to Dashboard</Button>}
      />
    );
  }

  const totalWeight = categories
    .filter((c) => c.isActive)
    .reduce((sum, c) => sum + Number(weightsDraft[c.id] ?? c.weightPercent), 0);

  const handleSaveWeights = async () => {
    if (totalWeight !== 100) {
      toast.error(`Active category weights must total exactly 100% (currently ${totalWeight}%).`);
      return;
    }
    setSavingWeights(true);
    try {
      await updateAdminCategoryWeights(
        categories.map((c) => ({
          id: c.id,
          weightPercent: Number(weightsDraft[c.id] ?? c.weightPercent),
          isActive: c.isActive,
        }))
      );
      toast.success('Matching category weights updated.');
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save weights');
    } finally {
      setSavingWeights(false);
    }
  };

  const handleToggleQuestion = async (qId: string, field: 'isActive' | 'isRequired', value: boolean) => {
    try {
      await updateAdminQuestion(qId, { [field]: value });
      toast.success('Question updated.');
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update question');
    }
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const optionLines =
      newType === 'text'
        ? []
        : newOptionsText
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .map((label, idx) => ({ label, numericScore: idx + 1 }));

    if (newType !== 'text' && optionLines.length < 2) {
      toast.error('Please enter at least 2 answer options (one per line).');
      return;
    }

    setCreatingQ(true);
    try {
      await createAdminQuestion({
        categoryId: newCategoryId || categories[0]?.id,
        promptText: newPrompt.trim(),
        helpText: newHelp.trim(),
        questionType: newType,
        isRequired: newRequired,
        matchRule: newType === 'text' ? 'info' : newType === 'multi_select' ? 'overlap' : newRule,
        strengthLabel: newStrength.trim() || 'Aligned preference on this lifestyle topic',
        conflictLabel: newConflict.trim() || 'Different preferences to discuss on this topic',
        options: optionLines,
      });
      toast.success('New dynamic question added to questionnaire.');
      setCreateOpen(false);
      setNewPrompt('');
      setNewHelp('');
      setNewStrength('');
      setNewConflict('');
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create question');
    } finally {
      setCreatingQ(false);
    }
  };

  const handleUpdateUser = async (
    targetId: string,
    status: 'active' | 'suspended' | 'deactivated'
  ) => {
    try {
      await updateAdminUserStatus(targetId, status);
      toast.success('User account updated.');
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update user');
    }
  };

  const handleModerateReport = async (
    reportId: string,
    reportedUserId: string,
    status: 'reviewed' | 'resolved' | 'dismissed',
    suspendReportedUser = false
  ) => {
    try {
      await moderateAdminReport(
        reportId,
        reportedUserId,
        status,
        suspendReportedUser
          ? 'Account suspended following moderation review.'
          : `Marked ${status} by administrator.`,
        suspendReportedUser
      );
      toast.success(suspendReportedUser ? 'Report resolved and user suspended.' : `Report marked ${status}.`);
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update report');
    }
  };

  const handleGrant = async () => {
    if (!grantFor) return;
    setPlanBusy(true);
    try {
      const until = await grantPremium(grantFor.id, grantPlan);
      toast.success(`${grantFor.displayName} is Premium until ${formatFullDate(until)}.`);
      setGrantFor(null);
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to upgrade user');
    } finally {
      setPlanBusy(false);
    }
  };

  const handleRevoke = async (u: AdminUserRow) => {
    if (!window.confirm(`Move ${u.displayName} back to the Free plan now?`)) return;
    try {
      await revokePremium(u.id);
      toast.success(`${u.displayName} is back on the Free plan.`);
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to change plan');
    }
  };

  if (loading) {
    return <Skeleton className="h-96 w-full" />;
  }

  if (!overview) {
    return (
      <EmptyState
        title="Unable to load the admin dashboard"
        description={loadError || 'Something went wrong while loading admin data.'}
        action={
          <Button
            onClick={() => {
              setLoading(true);
              loadAll();
            }}
          >
            Try again
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-stone-950 dark:text-rose-50">
            Admin Dashboard
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-rose-200/70">
            Configure matching weights, manage dynamic questionnaire items, oversee accounts, and
            moderate reports.
          </p>
        </div>

        <ScrollTabs activeKey={tab} role="tablist" className="inline-flex items-center gap-1 rounded-xl bg-rose-100/70 p-1 border border-rose-200/80 dark:bg-card-dark dark:border-border-dark">
          {(
            [
              { key: 'overview', label: 'Overview & Weights' },
              { key: 'questionnaire', label: 'Questionnaire' },
              { key: 'users', label: `Users (${users.length})` },
              { key: 'reports', label: `Reports (${overview.openReports})` },
              { key: 'payments', label: `Payments (${pendingPayments})` },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`rounded-lg px-3.5 py-2 text-sm font-medium whitespace-nowrap md:py-1.5 md:text-xs transition-colors cursor-pointer ${
                tab === t.key
                  ? 'bg-white text-rose-700 shadow-xs dark:bg-hover-dark dark:text-rose-100'
                  : 'text-stone-600 hover:text-stone-950 dark:text-rose-200/70 dark:hover:text-rose-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </ScrollTabs>
      </div>

      {/* Tab 1: Overview & Category Weights */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
            {[
              { label: 'Total Users', value: overview.totalUsers },
              { label: 'Completed Profiles', value: overview.completedProfiles },
              { label: 'Active Questions', value: overview.activeQuestions },
              { label: 'Accepted Matches', value: overview.totalConnections },
              { label: 'Messages Sent', value: overview.totalMessages },
              { label: 'Open Reports', value: overview.openReports },
            ].map((stat) => (
              <Card key={stat.label} className="p-3.5 sm:p-4">
                <p className="text-xs text-stone-500 dark:text-rose-200/65">{stat.label}</p>
                <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-rose-50">
                  {stat.value}
                </p>
              </Card>
            ))}
          </div>

          <Card className="p-4 sm:p-6">
            <div className="flex flex-col justify-between gap-4 border-b border-rose-100 pb-4 dark:border-border-dark sm:flex-row sm:items-center">
              <div>
                <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
                  Matching Engine Category Weights
                </h3>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-rose-200/65">
                  Adjust category weights dynamically. Active weights must sum to 100%.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={`font-mono text-sm font-semibold tabular-nums ${
                    totalWeight === 100
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  Total: {totalWeight}%
                </span>
                <Button
                  size="sm"
                  disabled={totalWeight !== 100 || savingWeights}
                  onClick={handleSaveWeights}
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingWeights ? 'Saving...' : 'Save Weights'}
                </Button>
              </div>
            </div>

            <div className="mt-4 divide-y divide-rose-100 dark:divide-border-dark">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-sm font-semibold text-stone-900 dark:text-rose-50">
                      {cat.name}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-rose-200/65">
                      {cat.questions.filter((q) => q.isActive).length} active questions ·{' '}
                      {cat.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      className="w-24 font-mono tabular-nums text-right"
                      value={weightsDraft[cat.id] ?? cat.weightPercent}
                      onChange={(e) =>
                        setWeightsDraft((prev) => ({
                          ...prev,
                          [cat.id]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        }))
                      }
                    />
                    <span className="text-xs text-stone-500 dark:text-rose-200/65">%</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Tab 2: Dynamic Questionnaire Manager */}
      {tab === 'questionnaire' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-stone-600 dark:text-rose-200/70">
              Add new questions or toggle active/required status. Frontend forms update automatically.
            </p>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Question
            </Button>
          </div>

          {categories.map((cat) => (
            <Card key={cat.id} className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-rose-100 bg-rose-50/60 px-5 py-3 dark:border-border-dark dark:bg-subtle-dark">
                <h3 className="font-display text-sm font-semibold text-stone-950 dark:text-rose-50">
                  {cat.name}
                </h3>
                <span className="font-mono text-xs tabular-nums text-rose-700/80 dark:text-rose-300">
                  Weight {cat.weightPercent}%
                </span>
              </div>
              <div className="divide-y divide-rose-100 dark:divide-border-dark">
                {cat.questions.map((q) => (
                  <div
                    key={q.id}
                    className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          q.isActive
                            ? 'text-stone-900 dark:text-rose-50'
                            : 'text-stone-400 line-through dark:text-rose-200/40'
                        }`}
                      >
                        {q.promptText}
                      </p>
                      <p className="mt-0.5 text-xs text-stone-500 dark:text-rose-200/65">
                        {q.questionType.replace('_', ' ')} · rule: {q.matchRule} ·{' '}
                        {q.options.length} options
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleToggleQuestion(q.id, 'isRequired', !q.isRequired)}
                      >
                        {q.isRequired ? 'Required' : 'Optional'}
                      </Button>
                      <Button
                        size="sm"
                        variant={q.isActive ? 'ghost' : 'secondary'}
                        onClick={() => handleToggleQuestion(q.id, 'isActive', !q.isActive)}
                      >
                        {q.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Tab 3: User Management */}
      {tab === 'users' && (
        <Card className="overflow-x-auto">
          <table className="table-cards w-full text-left text-sm">
            <thead className="border-b border-rose-200/80 bg-rose-50/60 text-xs text-stone-500 dark:border-border-dark dark:bg-subtle-dark dark:text-rose-200/65">
              <tr>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Location</th>
                <th className="px-4 py-3 font-medium">Onboarding</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Plan</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rose-100 dark:divide-border-dark">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-rose-50/40 dark:hover:bg-hover-dark/50 transition-colors">
                  <td data-label="" className="px-4 py-3">
                    <p className="font-medium text-stone-900 dark:text-rose-50">
                      {u.displayName || 'Unnamed'}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-rose-200/65">{u.email}</p>
                  </td>
                  <td data-label="Location" className="px-4 py-3 text-xs text-stone-600 dark:text-rose-200/75">
                    {u.preferredLocation || '—'}
                  </td>
                  <td data-label="Onboarding" className="px-4 py-3 text-xs text-stone-600 dark:text-rose-200/75">
                    {u.profileCompleted && u.questionnaireCompleted ? 'Complete' : 'In Progress'}
                  </td>
                  <td data-label="Role" className="px-4 py-3 text-xs capitalize text-stone-700 dark:text-rose-100/85">
                    {u.role}
                  </td>
                  <td data-label="Status" className="px-4 py-3 text-xs capitalize text-stone-700 dark:text-rose-100/85">
                    {u.status}
                  </td>
                  <td data-label="Plan" className="px-4 py-3 text-xs text-stone-700 dark:text-rose-100/85">
                    {u.role === 'admin' ? (
                      'Admin'
                    ) : isActive(subscriptions.get(u.id) ?? null) ? (
                      <span className="font-medium text-emerald-700 dark:text-emerald-300">
                        Premium
                        <span className="block font-normal text-stone-500 dark:text-rose-200/60">
                          until {formatFullDate(subscriptions.get(u.id)!.expiresAt)}
                        </span>
                      </span>
                    ) : (
                      'Free'
                    )}
                  </td>
                  <td data-label="Actions" className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-2">
                      {u.role !== 'admin' &&
                        !u.id.startsWith('seed_') &&
                        (isActive(subscriptions.get(u.id) ?? null) ? (
                          <Button size="sm" variant="outline" onClick={() => handleRevoke(u)}>
                            Set to Free
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => setGrantFor(u)}>
                            Make Premium
                          </Button>
                        ))}
                      {u.status === 'active' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={u.id === user.id}
                          onClick={() => handleUpdateUser(u.id, 'suspended')}
                        >
                          Suspend
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleUpdateUser(u.id, 'active')}
                        >
                          Reactivate
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Tab 4: Reports & Moderation */}
      {tab === 'reports' && (
        <div className="space-y-4">
          {reports.length === 0 ? (
            <EmptyState
              title="No user reports"
              description="Submitted profile and conduct reports will appear here for moderation review."
            />
          ) : (
            <Card className="divide-y divide-rose-100 dark:divide-border-dark">
              {reports.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-start"
                >
                  <div>
                    <p className="text-sm font-semibold text-stone-950 dark:text-rose-50">
                      {r.reason}{' '}
                      <span className="ml-2 text-xs font-normal capitalize text-stone-500 dark:text-rose-200/65">
                        · Status: {r.status}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-stone-600 dark:text-rose-200/70">
                      Reported user: <span className="font-medium">{r.reportedName}</span> (
                      {r.reportedUserStatus}) · Reported by {r.reporterName} ·{' '}
                      <span className="font-mono tabular-nums">{formatTimestamp(r.createdAt)}</span>
                    </p>
                    {r.details && (
                      <p className="mt-2 text-sm text-stone-700 dark:text-rose-100/85">{r.details}</p>
                    )}
                    {r.adminNotes && (
                      <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
                        Admin note: {r.adminNotes}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {r.status === 'open' && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleModerateReport(r.id, r.reportedUserId, 'dismissed', false)}
                        >
                          Dismiss
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleModerateReport(r.id, r.reportedUserId, 'resolved', false)}
                        >
                          Mark Resolved
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => handleModerateReport(r.id, r.reportedUserId, 'resolved', true)}
                        >
                          Suspend User
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </Card>
          )}
        </div>
      )}

      {tab === 'payments' && <AdminPayments pendingCount={pendingPayments} />}

      <Modal
        open={Boolean(grantFor)}
        onClose={() => setGrantFor(null)}
        title="Upgrade to Premium"
        description={grantFor ? `Give ${grantFor.displayName} Premium without a payment. Use Payments to confirm a member's transfer.` : ''}
      >
        <div className="space-y-4">
          <Select value={grantPlan} onChange={(e) => setGrantPlan(e.target.value as PlanId)}>
            {(Object.keys(PREMIUM_PLANS) as PlanId[]).map((id) => (
              <option key={id} value={id}>
                {PREMIUM_PLANS[id].name}
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setGrantFor(null)}>
              Cancel
            </Button>
            <Button disabled={planBusy} onClick={handleGrant}>
              {planBusy ? 'Saving...' : 'Upgrade'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Create Question Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Questionnaire Question"
        description="New questions appear automatically in the user questionnaire and feed directly into the matching engine."
      >
        <form onSubmit={handleCreateQuestion} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700 dark:text-rose-100/85">
                Category
              </label>
              <Select value={newCategoryId} onChange={(e) => setNewCategoryId(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700 dark:text-rose-100/85">
                Question type
              </label>
              <Select value={newType} onChange={(e) => setNewType(e.target.value as QuestionType)}>
                <option value="single_select">Single select</option>
                <option value="multi_select">Multi select</option>
                <option value="scale">Scale (1–5)</option>
                <option value="text">Written answer</option>
              </Select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-stone-700 dark:text-rose-100/85">
              Question prompt *
            </label>
            <Input
              required
              value={newPrompt}
              onChange={(e) => setNewPrompt(e.target.value)}
              placeholder="e.g., How do you prefer to keep the thermostat temperature?"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-stone-700 dark:text-rose-100/85">
              Helper text (optional)
            </label>
            <Input
              value={newHelp}
              onChange={(e) => setNewHelp(e.target.value)}
              placeholder="Brief explanation shown beneath the question"
            />
          </div>

          {newType !== 'text' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700 dark:text-rose-100/85">
                Answer options (one per line) *
              </label>
              <Textarea
                rows={4}
                value={newOptionsText}
                onChange={(e) => setNewOptionsText(e.target.value)}
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700 dark:text-rose-100/85">
                Match strength text
              </label>
              <Input
                value={newStrength}
                onChange={(e) => setNewStrength(e.target.value)}
                placeholder="Similar thermostat comfort level"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700 dark:text-rose-100/85">
                Potential difference text
              </label>
              <Input
                value={newConflict}
                onChange={(e) => setNewConflict(e.target.value)}
                placeholder="Different temperature preferences"
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-rose-100/85 cursor-pointer">
              <input
                type="checkbox"
                checked={newRequired}
                onChange={(e) => setNewRequired(e.target.checked)}
                className="h-4 w-4 accent-rose-600"
              />
              <span>Required question</span>
            </label>

            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creatingQ}>
                {creatingQ ? 'Creating...' : 'Create Question'}
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
