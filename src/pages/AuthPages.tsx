import React, { useState } from 'react';
import { toast } from 'sonner';
import { ArrowRight, Lock, Mail, User } from 'lucide-react';
import { Button, Card, Input } from '../components/ui/primitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.77H1.4v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.39 14.32a7.21 7.21 0 0 1 0-4.64V6.59H1.4a12 12 0 0 0 0 10.82l3.99-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.59 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.4 6.59l3.99 3.09A7.16 7.16 0 0 1 12 4.77Z"
      />
    </svg>
  );
}

function formatAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : 'Authentication failed';
  if (msg.includes('operation-not-allowed')) {
    return 'This sign-in method is not enabled yet. Enable it in Firebase Console → Authentication → Sign-in method.';
  }
  if (msg.includes('unauthorized-domain')) {
    return `Google sign-in is not allowed from "${window.location.hostname}". Add it in Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (msg.includes('invalid-credential') || msg.includes('wrong-password') || msg.includes('user-not-found')) {
    return 'Invalid email or password.';
  }
  if (msg.includes('email-already-in-use')) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (msg.includes('weak-password')) {
    return 'Password should be at least 6 characters long.';
  }
  if (msg.includes('popup-closed-by-user')) {
    return 'Sign-in popup was closed before completing.';
  }
  if (msg.includes('popup-blocked')) {
    return 'Please allow popups for this site to sign in with Google.';
  }
  return msg;
}

function FirebaseAuthCard({
  mode,
  onNavigate,
}: {
  mode: 'login' | 'register';
  onNavigate: (path: string) => void;
}) {
  const { signInWithGoogle, loginWithEmail, registerWithEmail, resetPasswordEmail } = useAuth();
  const [submittingGoogle, setSubmittingGoogle] = useState(false);
  const [submittingEmail, setSubmittingEmail] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleGoogleAuth = async () => {
    setSubmittingGoogle(true);
    try {
      const { profile } = await signInWithGoogle();
      toast.success('Signed in to RoomieRader');
      if (!profile.profileCompleted || !profile.questionnaireCompleted) {
        onNavigate('/onboarding');
      } else {
        onNavigate('/dashboard');
      }
    } catch (err) {
      toast.error(formatAuthError(err));
    } finally {
      setSubmittingGoogle(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setSubmittingEmail(true);
    try {
      if (mode === 'register') {
        if (displayName.trim().length < 2) {
          toast.error('Please enter a display name (at least 2 characters).');
          return;
        }
        await registerWithEmail(email, password, displayName);
        toast.success('Account created! Let’s complete your profile and questionnaire.');
        onNavigate('/onboarding');
      } else {
        const { profile } = await loginWithEmail(email, password);
        toast.success('Welcome back to RoomieRader');
        if (!profile.profileCompleted || !profile.questionnaireCompleted) {
          onNavigate('/onboarding');
        } else {
          onNavigate('/dashboard');
        }
      }
    } catch (err) {
      toast.error(formatAuthError(err));
    } finally {
      setSubmittingEmail(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      toast.error('Enter your email address above first, then click Forgot password.');
      return;
    }
    setSendingReset(true);
    try {
      await resetPasswordEmail(email);
      toast.success('Password reset email sent. Check your inbox.');
    } catch (err) {
      toast.error(formatAuthError(err));
    } finally {
      setSendingReset(false);
    }
  };

  const busy = submittingGoogle || submittingEmail || sendingReset;

  return (
    <main className="mx-auto flex min-h-[calc(100vh-140px)] max-w-md flex-col justify-center px-6 py-14">
      <div className="mb-8">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-stone-950 dark:text-rose-50">
          {mode === 'login' ? 'Sign in to RoomieRader' : 'Create your RoomieRader account'}
        </h1>
        <p className="mt-2 text-sm text-stone-600 dark:text-rose-200/70">
          {mode === 'login'
            ? 'Access your weighted compatibility matches, connection requests, and real-time messages.'
            : 'Sign up with Google or email to start your guided roommate compatibility questionnaire.'}
        </p>
      </div>

      <Card className="p-6">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          disabled={busy}
          onClick={handleGoogleAuth}
        >
          <GoogleMark />
          <span>{submittingGoogle ? 'Connecting with Google...' : 'Continue with Google'}</span>
        </Button>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-rose-200/70 dark:bg-border-dark" />
          <span className="text-xs text-stone-400 dark:text-rose-200/50">or with email</span>
          <div className="h-px flex-1 bg-rose-200/70 dark:bg-border-dark" />
        </div>

        <form onSubmit={handleEmailSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
                Display name
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-rose-400/80" />
                <Input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  placeholder="Alex Morgan"
                  className="pl-9"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Email address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-rose-400/80" />
              <Input
                type="email"
                required
                placeholder="you@example.com"
                className="pl-9"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-stone-700 dark:text-rose-100">
                Password
              </label>
              {mode === 'login' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleForgotPassword}
                  className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400 cursor-pointer"
                >
                  {sendingReset ? 'Sending...' : 'Forgot password?'}
                </button>
              )}
            </div>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-rose-400/80" />
              <Input
                type="password"
                required
                minLength={6}
                placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter your password'}
                className="pl-9"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          <Button type="submit" className="w-full" disabled={busy}>
            {submittingEmail
              ? mode === 'login'
                ? 'Signing in...'
                : 'Creating account...'
              : mode === 'login'
              ? 'Sign In with Email'
              : 'Create Account'}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <div className="mt-6 border-t border-rose-100 pt-5 text-center text-xs text-stone-500 dark:border-border-dark dark:text-rose-200/60">
          {mode === 'login' ? (
            <>
              New to RoomieRader?{' '}
              <button
                type="button"
                onClick={() => onNavigate('/register')}
                className="font-medium text-rose-600 hover:underline dark:text-rose-400 cursor-pointer"
              >
                Create an account
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="font-medium text-rose-600 hover:underline dark:text-rose-400 cursor-pointer"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </Card>
    </main>
  );
}

export function LoginPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return <FirebaseAuthCard mode="login" onNavigate={onNavigate} />;
}

export function RegisterPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return <FirebaseAuthCard mode="register" onNavigate={onNavigate} />;
}
