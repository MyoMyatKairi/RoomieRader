import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, ArrowRight, Check, Save } from 'lucide-react';
import { Button, Card, ScoreBar, Skeleton, Textarea } from '../components/ui/primitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import {
  fetchUserQuestionnaire,
  saveUserQuestionnaireAnswers,
} from '../services/firestoreService.ts';
import type { QuestionCategoryItem } from '@shared/types.ts';

interface QuestionnairePageProps {
  onboardingMode?: boolean;
  onCompleted?: () => void;
}

export function QuestionnairePage({ onboardingMode = false, onCompleted }: QuestionnairePageProps) {
  const { user, refreshMe } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<QuestionCategoryItem[]>([]);
  const [answers, setAnswers] = useState<
    Record<string, { selectedOptionIds: string[]; textAnswer: string }>
  >({});
  const [activeStep, setActiveStep] = useState(0);
  const [missingIds, setMissingIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!user) return;
    fetchUserQuestionnaire(user.id)
      .then((res) => {
        setCategories(res.categories);
        setAnswers(res.answers);
      })
      .catch((err) =>
        toast.error(err instanceof Error ? err.message : 'Unable to load questionnaire')
      )
      .finally(() => setLoading(false));
  }, [user]);

  const allQuestions = categories.flatMap((c) => c.questions);
  const requiredQuestions = allQuestions.filter((q) => q.isRequired);
  const answeredRequired = requiredQuestions.filter((q) => {
    const a = answers[q.id];
    return Boolean(a && (a.selectedOptionIds.length > 0 || a.textAnswer.trim().length > 0));
  }).length;
  const completionPercent =
    requiredQuestions.length > 0
      ? Math.min(100, Math.round((answeredRequired / requiredQuestions.length) * 100))
      : 100;

  const currentCategory = categories[activeStep];

  const handleSelectSingle = (questionId: string, optionId: string) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: { selectedOptionIds: [optionId], textAnswer: prev[questionId]?.textAnswer || '' },
    }));
    setMissingIds((prev) => {
      if (!prev.has(questionId)) return prev;
      const next = new Set(prev);
      next.delete(questionId);
      return next;
    });
  };

  const handleToggleMulti = (questionId: string, optionId: string) => {
    setAnswers((prev) => {
      const existing = prev[questionId]?.selectedOptionIds || [];
      const nextIds = existing.includes(optionId)
        ? existing.filter((id) => id !== optionId)
        : [...existing, optionId];
      return {
        ...prev,
        [questionId]: { selectedOptionIds: nextIds, textAnswer: prev[questionId]?.textAnswer || '' },
      };
    });
  };

  const handleTextChange = (questionId: string, text: string) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: {
        selectedOptionIds: prev[questionId]?.selectedOptionIds || [],
        textAnswer: text,
      },
    }));
  };

  const persistCategoryAnswers = async (
    _categoryQuestions: QuestionCategoryItem['questions'],
    markCompleted = false
  ): Promise<boolean> => {
    if (!user) return false;
    setSaving(true);
    try {
      const requiredIds = requiredQuestions.map((q) => q.id);
      const res = await saveUserQuestionnaireAnswers(user.id, answers, requiredIds, markCompleted);
      if (markCompleted && res.missingRequiredIds.length > 0) {
        setMissingIds(new Set(res.missingRequiredIds));
        toast.error(`Please complete ${res.missingRequiredIds.length} remaining required question(s).`);
        return false;
      }
      if (markCompleted || res.questionnaireCompleted) {
        await refreshMe();
      }
      return true;
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unable to save answers');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const validateCurrentStep = (): boolean => {
    if (!currentCategory) return true;
    const missing = currentCategory.questions.filter((q) => {
      if (!q.isRequired) return false;
      const a = answers[q.id];
      return !(a && (a.selectedOptionIds.length > 0 || a.textAnswer.trim().length > 0));
    });
    if (missing.length > 0) {
      setMissingIds(new Set(missing.map((m) => m.id)));
      toast.error(`Please answer ${missing.length} required question(s) in this section.`);
      return false;
    }
    return true;
  };

  const handleNext = async () => {
    if (!currentCategory) return;
    if (!validateCurrentStep()) return;
    const ok = await persistCategoryAnswers(currentCategory.questions, false);
    if (ok && activeStep < categories.length - 1) {
      setActiveStep((s) => s + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleStepClick = async (idx: number) => {
    if (currentCategory) {
      await persistCategoryAnswers(currentCategory.questions, false);
    }
    setActiveStep(idx);
  };

  const handleFinish = async () => {
    if (!validateCurrentStep()) return;
    const missingAll = requiredQuestions.filter((q) => {
      const a = answers[q.id];
      return !(a && (a.selectedOptionIds.length > 0 || a.textAnswer.trim().length > 0));
    });
    if (missingAll.length > 0) {
      setMissingIds(new Set(missingAll.map((m) => m.id)));
      const firstMissingCatIdx = categories.findIndex((c) =>
        c.questions.some((q) => q.id === missingAll[0].id)
      );
      if (firstMissingCatIdx >= 0) setActiveStep(firstMissingCatIdx);
      toast.error(`Please finish all required questions (${missingAll.length} remaining).`);
      return;
    }

    const ok = await persistCategoryAnswers(allQuestions, true);
    if (ok) {
      toast.success(
        onboardingMode
          ? 'Questionnaire complete! Calculating your personalized roommate matches.'
          : 'Questionnaire updated! Your compatibility scores have been refreshed.'
      );
      if (onCompleted) onCompleted();
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!currentCategory) {
    return <p className="text-sm text-stone-500 dark:text-rose-200/60">No active questionnaire categories found.</p>;
  }

  return (
    <div className="space-y-6">
      {/* Progress Header */}
      <Card className="p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
              Step {activeStep + 1} of {categories.length} · Category weight{' '}
              <span className="font-mono tabular-nums">{currentCategory.weightPercent}%</span>
            </p>
            <h2 className="mt-1 font-display text-xl font-semibold text-stone-950 dark:text-rose-50">
              {currentCategory.name}
            </h2>
            <p className="mt-0.5 text-sm text-stone-600 dark:text-rose-200/70">
              {currentCategory.description}
            </p>
          </div>
          <div className="sm:text-right shrink-0">
            <p className="font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-rose-50">
              {completionPercent}%
            </p>
            <p className="text-xs text-stone-500 dark:text-rose-200/60 tabular-nums">
              {answeredRequired} / {requiredQuestions.length} required answered
            </p>
          </div>
        </div>
        <ScoreBar score={completionPercent} className="mt-4" />

        {/* Step selector */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {categories.map((cat, idx) => {
            const catRequired = cat.questions.filter((q) => q.isRequired);
            const catDone = catRequired.every((q) => {
              const a = answers[q.id];
              return Boolean(a && (a.selectedOptionIds.length > 0 || a.textAnswer.trim().length > 0));
            });
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleStepClick(idx)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  idx === activeStep
                    ? 'bg-rose-600 text-white dark:bg-rose-500 dark:text-white'
                    : catDone
                    ? 'bg-rose-500/12 text-rose-700 hover:bg-rose-500/18 dark:bg-rose-500/15 dark:text-rose-300'
                    : 'bg-rose-50/80 text-stone-600 hover:bg-rose-100/70 dark:bg-hover-dark dark:text-rose-200/70 dark:hover:bg-border-dark'
                }`}
              >
                {catDone && <Check className="h-3 w-3" />}
                <span>
                  {idx + 1}. {cat.name.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Questions List */}
      <div className="space-y-4">
        {currentCategory.questions.map((q, qIdx) => {
          const ans = answers[q.id] || { selectedOptionIds: [], textAnswer: '' };
          const isMissing = missingIds.has(q.id);
          return (
            <Card
              key={q.id}
              className={`p-6 transition-colors ${
                isMissing ? 'border-red-400 dark:border-red-500/80' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
                    {qIdx + 1}. {q.promptText}
                    {q.isRequired && <span className="ml-1 text-rose-600 dark:text-rose-400">*</span>}
                  </h3>
                  {q.helpText && (
                    <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">{q.helpText}</p>
                  )}
                </div>
                <span className="text-xs text-stone-400 dark:text-rose-200/50 whitespace-nowrap shrink-0">
                  {q.isRequired ? 'Required' : 'Optional'}
                </span>
              </div>

              {q.questionType === 'text' ? (
                <div className="mt-4">
                  <Textarea
                    value={ans.textAnswer}
                    onChange={(e) => handleTextChange(q.id, e.target.value)}
                    placeholder="Share any specific notes or preferences..."
                    maxLength={500}
                  />
                </div>
              ) : (
                <div
                  className={`mt-4 grid gap-2.5 ${
                    q.questionType === 'multi_select'
                      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                      : 'grid-cols-1 sm:grid-cols-2'
                  }`}
                >
                  {q.options.map((opt) => {
                    const selected = ans.selectedOptionIds.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          q.questionType === 'multi_select'
                            ? handleToggleMulti(q.id, opt.id)
                            : handleSelectSingle(q.id, opt.id)
                        }
                        className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-all cursor-pointer ${
                          selected
                            ? 'border-rose-500 bg-rose-50/80 text-stone-950 font-medium dark:border-rose-400 dark:bg-rose-500/15 dark:text-rose-50'
                            : 'border-rose-200/80 bg-white text-stone-700 hover:border-rose-300 hover:bg-rose-50/40 dark:border-border-strong-dark dark:bg-sidebar-dark dark:text-rose-100/85 dark:hover:border-rose-800/70 dark:hover:bg-subtle-dark'
                        }`}
                      >
                        <span>{opt.label}</span>
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                            selected
                              ? 'border-rose-600 bg-rose-600 text-white dark:border-rose-400 dark:bg-rose-400 dark:text-stone-950'
                              : 'border-rose-300 dark:border-border-strong-dark'
                          }`}
                        >
                          {selected && <Check className="h-2.5 w-2.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {isMissing && (
                <p className="mt-2.5 text-xs font-medium text-red-600 dark:text-red-400">
                  Please select an option for this required question.
                </p>
              )}
            </Card>
          );
        })}
      </div>

      {/* Navigation Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <Button
          type="button"
          variant="outline"
          disabled={activeStep === 0 || saving}
          onClick={async () => {
            await persistCategoryAnswers(currentCategory.questions, false);
            setActiveStep((s) => Math.max(0, s - 1));
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          <ArrowLeft className="h-4 w-4" />
          Previous Category
        </Button>

        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            onClick={async () => {
              const ok = await persistCategoryAnswers(currentCategory.questions, false);
              if (ok) toast.success('Progress saved.');
            }}
          >
            <Save className="h-4 w-4" />
            Save Draft
          </Button>

          {activeStep < categories.length - 1 ? (
            <Button type="button" disabled={saving} onClick={handleNext}>
              {saving ? 'Saving...' : 'Save & Next Category'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button type="button" disabled={saving} onClick={handleFinish}>
              <Check className="h-4 w-4" />
              {saving
                ? 'Calculating Matches...'
                : onboardingMode
                ? 'Complete & View Matches'
                : 'Save & Update Matches'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
