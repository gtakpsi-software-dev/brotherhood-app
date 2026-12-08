"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Page from "@/components/ui/Page";
import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";
import { Input, Label } from "@/components/ui/Field";
import { api, getToken, setToken } from "@/lib/api";
import useSeason from "@/lib/useSeason";

const COOLDOWN = 60;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return [left, () => setLeft(COOLDOWN)];
}

export default function LoginPage() {
  const router = useRouter();
  const { emailDomains } = useSeason();
  const domainHint = emailDomains.map((domain) => `@${domain}`).join(" or ");
  const [step, setStep] = useState("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [cooldown, startCooldown] = useCountdown();
  const codeRef = useRef(null);
  const verifying = useRef(false);

  useEffect(() => {
    if (getToken()) router.replace("/me");
  }, [router]);

  useEffect(() => {
    if (step === "code" && !busy) codeRef.current?.focus();
  }, [step, busy]);

  const send = async () => {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      await api.sendCode(email.trim().toLowerCase());
      startCooldown();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submitEmail = async (event) => {
    event.preventDefault();
    if (!EMAIL.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    const domain = email.trim().toLowerCase().split("@")[1];
    if (emailDomains.length && !emailDomains.includes(domain)) {
      setError(`Use your ${domainHint} email.`);
      return;
    }
    if (await send()) setStep("code");
  };

  const resend = async () => {
    if (cooldown > 0) return;
    setCode("");
    if (await send()) setInfo("We sent a new code. Only the newest code works.");
  };

  const verify = async (value) => {
    if (verifying.current || value.length !== 6) return;
    verifying.current = true;
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const { token, registered } = await api.verifyCode(email.trim().toLowerCase(), value);
      setToken(token);
      router.replace(registered ? "/me" : "/register");
    } catch (err) {
      setError(err.message);
      setCode("");
      setBusy(false);
      verifying.current = false;
    }
  };

  const changeCode = (event) => {
    const digits = event.target.value.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    if (error) setError("");
    if (digits.length === 6) verify(digits);
  };

  if (step === "code") {
    return (
      <Page eyebrow="Rush sign-in" title="Check your email" description={`We sent a 6-digit code to ${email.trim()}. It expires in 10 minutes.`}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            verify(code);
          }}
          className="space-y-5"
        >
          <div>
            <Label htmlFor="code">6-digit code</Label>
            <Input
              ref={codeRef}
              id="code"
              name="code"
              value={code}
              onChange={changeCode}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={12}
              placeholder="123456"
              aria-invalid={error ? true : undefined}
              aria-describedby="code-help"
              className="h-14 text-center font-display text-2xl tracking-[0.5em]"
              disabled={busy}
            />
            <p id="code-help" className="mt-2 text-sm text-muted">
              Can&apos;t find it? Check spam and promotions.
            </p>
          </div>

          <Notice tone="error">{error}</Notice>
          <Notice tone="success">{info}</Notice>

          <Button type="submit" size="lg" disabled={busy || code.length !== 6} className="w-full">
            {busy ? "Checking..." : "Continue"}
          </Button>

          <div className="flex flex-col items-center gap-1 pt-2 text-sm">
            <button type="button" onClick={resend} disabled={busy || cooldown > 0} className="min-h-11 px-3 text-navy underline underline-offset-4 disabled:text-muted disabled:no-underline">
              {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep("email");
                setCode("");
                setError("");
                setInfo("");
              }}
              className="min-h-11 px-3 text-ink-soft underline underline-offset-4"
            >
              Use a different email
            </button>
          </div>
        </form>
      </Page>
    );
  }

  return (
    <Page eyebrow="Rush" title="Sign in or register" description="Enter your email and we'll send you a 6-digit code. New here? The same code starts your registration.">
      <form onSubmit={submitEmail} noValidate className="space-y-5">
        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (error) setError("");
            }}
            placeholder="gburdell3@gatech.edu"
            aria-invalid={error ? true : undefined}
            required
          />
          {domainHint && <p className="mt-2 text-sm text-muted">Use your {domainHint} email.</p>}
        </div>
        <Notice tone="error">{error}</Notice>
        <Button type="submit" size="lg" disabled={busy} className="w-full">
          {busy ? "Sending..." : "Send code"}
        </Button>
        <p className="text-center text-sm text-muted">No password needed. We only use your email for rush.</p>
      </form>
    </Page>
  );
}
