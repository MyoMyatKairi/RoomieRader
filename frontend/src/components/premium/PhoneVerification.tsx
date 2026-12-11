import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { ConfirmationResult } from 'firebase/auth';
import { BadgeCheck, Loader2, Phone, ShieldCheck } from 'lucide-react';
import { Button, Card, Input, Skeleton } from '../ui/primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { confirmPhoneCode, fetchIsVerified, sendPhoneCode } from '../../services/verificationService.ts';

// Layout and styling drafted with Gemini; behaviour wired by hand.

export function VerifiedBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400">
      <BadgeCheck className="h-3 w-3" />
      Verified
    </span>
  );
}

interface CardProps {
  loading: boolean;
  verified: boolean;
  step: 'phone' | 'code';
  busy: boolean;
  error: string;
  phone: string;
  code: string;
  onPhoneChange: (v: string) => void;
  onCodeChange: (v: string) => void;
  onSendCode: () => void;
  onConfirm: () => void;
  onBack: () => void;
  recaptchaId: string;
}

function PhoneVerificationCard(p: CardProps) {
  if (p.loading) {
    return (
      <Card className="p-6">
        <div className="space-y-4">
          <Skeleton className="h-10 w-10" />
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-11 w-full" />
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-6">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="rounded-full bg-rose-50 p-3 text-rose-500 dark:bg-hover-dark dark:text-rose-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
            Verify your phone number
          </h3>
          <p className="text-sm text-stone-600 dark:text-rose-200/70">
            Members with a Verified badge are trusted more. We never show your number to anyone.
          </p>
        </div>

        {p.verified ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-center dark:border-emerald-500/20 dark:bg-emerald-500/5">
            <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
              <BadgeCheck className="h-5 w-5" />
              Your phone is verified
            </div>
            <p className="text-sm text-emerald-700/80 dark:text-emerald-400/70">
              A Verified badge is shown on your profile.
            </p>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (p.step === 'phone') p.onSendCode();
              else p.onConfirm();
            }}
            className="flex flex-col gap-4"
          >
            {p.step === 'phone' ? (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="phone-input" className="ml-1 text-sm font-medium text-stone-700 dark:text-rose-200/90">
                    Phone number
                  </label>
                  <Input
                    id="phone-input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="081 234 5678"
                    value={p.phone}
                    onChange={(e) => p.onPhoneChange(e.target.value)}
                  />
                  <p className="px-1 text-xs text-stone-500 dark:text-rose-200/50">
                    Thai numbers or +country code. Standard SMS rates may apply.
                  </p>
                </div>
                <Button type="submit" disabled={p.busy || !p.phone.trim()} className="w-full">
                  {p.busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Phone className="h-4 w-4" />}
                  {p.busy ? 'Sending...' : 'Send code'}
                </Button>
              </>
            ) : (
              <>
                <div className="space-y-3">
                  <p className="text-center text-sm text-stone-600 dark:text-rose-200/70">
                    Enter the 6-digit code we sent to your phone
                  </p>
                  <Input
                    aria-label="6-digit verification code"
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="one-time-code"
                    placeholder="000000"
                    value={p.code}
                    onChange={(e) => p.onCodeChange(e.target.value.replace(/\D/g, ''))}
                    className="h-14 text-center font-mono text-lg tracking-widest"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Button type="submit" disabled={p.busy || p.code.length !== 6} className="w-full">
                    {p.busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    Verify
                  </Button>
                  <Button type="button" variant="ghost" onClick={p.onBack} className="w-full">
                    Use a different number
                  </Button>
                </div>
              </>
            )}

            {p.error && (
              <p role="alert" className="text-center text-sm font-medium text-red-600 dark:text-red-400">
                {p.error}
              </p>
            )}
          </form>
        )}

        {/* Mount point for the invisible reCAPTCHA check */}
        <div id={p.recaptchaId} />
      </div>
    </Card>
  );
}

/** Settings section: send an SMS code, confirm it, and show the result. */
export function PhoneVerificationSection() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [verified, setVerified] = useState(false);
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const confirmation = useRef<ConfirmationResult | null>(null);

  useEffect(() => {
    if (!user) return;
    fetchIsVerified(user.id)
      .then(setVerified)
      .catch((err) => console.error('Unable to read verification:', err))
      .finally(() => setLoading(false));
  }, [user?.id]);

  const handleSend = async () => {
    setBusy(true);
    setError('');
    try {
      confirmation.current = await sendPhoneCode(phone, 'phone-recaptcha');
      setStep('code');
      setCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send the code.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!user || !confirmation.current) return;
    setBusy(true);
    setError('');
    try {
      await confirmPhoneCode(confirmation.current, code, user.id);
      setVerified(true);
      toast.success('Phone verified. Your profile now shows a Verified badge.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify the code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PhoneVerificationCard
      loading={loading}
      verified={verified}
      step={step}
      busy={busy}
      error={error}
      phone={phone}
      code={code}
      onPhoneChange={setPhone}
      onCodeChange={setCode}
      onSendCode={handleSend}
      onConfirm={handleConfirm}
      onBack={() => {
        setStep('phone');
        setError('');
        confirmation.current = null;
      }}
      recaptchaId="phone-recaptcha"
    />
  );
}
