import React, { useState, useEffect } from 'react';
import { X, Mail, Lock, User, Eye, EyeOff, Loader2, CheckCircle2, AlertCircle, Shield } from 'lucide-react';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { useAuth, saveOAuthReturnPath } from '../../context/AuthContext';

export const AuthModal: React.FC = () => {
  const {
    isAuthModalOpen,
    authModalMode,
    authBannerMessage,
    isConfigured,
    closeAuthModal,
    setAuthModalMode,
    syncSessionFromClient,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<'google' | 'discord' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setShowPassword(false);
  }, [authModalMode, isAuthModalOpen]);

  useEffect(() => {
    if (!isAuthModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isAuthModalOpen, closeAuthModal]);

  if (!isAuthModalOpen) return null;

  const handleOAuthLogin = async (provider: 'google' | 'discord') => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setOauthLoading(provider);
    try {
      const client = await getSupabaseClient();
      if (!client) {
        setErrorMsg('Authentication service is currently unavailable.');
        return;
      }

      saveOAuthReturnPath();
      const { error } = await client.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        setErrorMsg(error.message || `Could not sign in with ${provider}.`);
      }
    } catch {
      setErrorMsg(`Failed to start ${provider} sign-in.`);
    } finally {
      setOauthLoading(null);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg('Please enter your email and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const client = await getSupabaseClient();
      if (!client) {
        setErrorMsg('Authentication service is currently unavailable.');
        return;
      }

      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setErrorMsg(error.message || 'Invalid email or password.');
        return;
      }

      if (data?.session) {
        await syncSessionFromClient();
        closeAuthModal();
      }
    } catch {
      setErrorMsg('Unable to sign in right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanUser = username.trim();
    const cleanDisplay = (displayName.trim() || cleanUser).trim().slice(0, 40);
    const cleanEmail = email.trim();

    if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanUser)) {
      setErrorMsg('Username must be 3–20 characters using only letters, numbers, and underscores.');
      return;
    }
    if (!cleanEmail) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    setIsSubmitting(true);
    try {
      const client = await getSupabaseClient();
      if (!client) {
        setErrorMsg('Authentication service is currently unavailable.');
        return;
      }

      saveOAuthReturnPath();
      const { data, error } = await client.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          data: {
            preferred_username: cleanUser,
            full_name: cleanDisplay,
          },
        },
      });

      if (error) {
        setErrorMsg(error.message || 'Registration failed. Please check your details.');
        return;
      }

      if (data?.user && !data?.session) {
        setSuccessMsg(
          'Account created! Check your email inbox and click the verification link to activate your account.'
        );
      } else {
        setSuccessMsg('Welcome to DevilMotion!');
      }
    } catch {
      setErrorMsg('Unable to create account right now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!email.trim()) {
      setErrorMsg('Please enter your account email address.');
      return;
    }

    setIsSubmitting(true);
    try {
      const client = await getSupabaseClient();
      if (!client) {
        setErrorMsg('Authentication service is currently unavailable.');
        return;
      }

      const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback?type=recovery`,
      });

      if (error) {
        setErrorMsg(error.message || 'Failed to send reset email.');
        return;
      }
      setSuccessMsg('Password reset link sent! Check your email inbox.');
    } catch {
      setErrorMsg('Unable to send password reset email right now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (password.length < 8) {
      setErrorMsg('New password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const client = await getSupabaseClient();
      if (!client) {
        setErrorMsg('Authentication service is currently unavailable.');
        return;
      }

      const { error } = await client.auth.updateUser({ password });
      if (error) {
        setErrorMsg(error.message || 'Failed to reset password.');
        return;
      }
      setSuccessMsg('Password updated cleanly! You are now signed in.');
      setTimeout(() => closeAuthModal(), 1500);
    } catch {
      setErrorMsg('Unable to update password right now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[2147483645] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="DevilMotion Authentication"
      onClick={closeAuthModal}
    >
      <div
        className="w-full max-w-md bg-[#101018] border border-white/10 rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,0.85)] overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-[#161622] border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#F01428]/20 border border-[#F01428]/40 flex items-center justify-center">
              <Shield className="w-4 h-4 text-[#F01428]" />
            </div>
            <div>
              <h2 className="text-base font-black text-white font-heading leading-tight">
                {authModalMode === 'login' && 'Sign In to DevilMotion'}
                {authModalMode === 'signup' && 'Create DevilMotion Account'}
                {authModalMode === 'forgot' && 'Reset Your Password'}
                {authModalMode === 'reset' && 'Set New Password'}
              </h2>
              <p className="text-[11px] text-[#9E9EB2]">
                Comment, react, and sync your voice across devices
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close authentication modal"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-[#F01428] text-[#9E9EB2] hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto custom-scrollbar">
          {!isConfigured && (
            <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs text-amber-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Account authentication is awaiting environment configuration on this host.</span>
            </div>
          )}

          {authBannerMessage && (
            <div className="p-3 rounded-xl bg-[#F01428]/15 border border-[#F01428]/30 text-xs text-[#FF8A95] font-medium">
              {authBannerMessage}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* OAuth Social Buttons (for login / signup) */}
          {(authModalMode === 'login' || authModalMode === 'signup') && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={oauthLoading !== null || !isConfigured}
                  onClick={() => handleOAuthLogin('google')}
                  className="h-10 px-3.5 rounded-xl bg-white hover:bg-gray-100 text-gray-900 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                >
                  {oauthLoading === 'google' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                      />
                    </svg>
                  )}
                  <span>Google</span>
                </button>

                <button
                  type="button"
                  disabled={oauthLoading !== null || !isConfigured}
                  onClick={() => handleOAuthLogin('discord')}
                  className="h-10 px-3.5 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                >
                  {oauthLoading === 'discord' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                    </svg>
                  )}
                  <span>Discord</span>
                </button>
              </div>

              <div className="relative flex items-center py-1">
                <div className="flex-1 border-t border-white/10" />
                <span className="px-3 text-[10px] font-bold uppercase tracking-wider text-[#6E6E82]">
                  or continue with email
                </span>
                <div className="flex-1 border-t border-white/10" />
              </div>
            </>
          )}

          {/* LOGIN FORM */}
          {authModalMode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#C4C4D4]">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#707085] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#181823] border border-white/10 focus:border-[#F01428] text-sm text-white placeholder-[#646478] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#C4C4D4]">Password</label>
                  <button
                    type="button"
                    onClick={() => setAuthModalMode('forgot')}
                    className="text-[11px] font-semibold text-[#F01428] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#707085] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full h-10 pl-9 pr-10 rounded-xl bg-[#181823] border border-white/10 focus:border-[#F01428] text-sm text-white placeholder-[#646478] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(s => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#707085] hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !isConfigured}
                className="w-full h-10 rounded-xl bg-[#F01428] hover:bg-[#D01020] disabled:opacity-50 text-white font-bold text-sm transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-[#F01428]/25"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Sign In</span>
              </button>

              <p className="text-center text-xs text-[#9E9EB2] pt-1">
                New to DevilMotion?{' '}
                <button
                  type="button"
                  onClick={() => setAuthModalMode('signup')}
                  className="text-[#F01428] font-bold hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </p>
            </form>
          )}

          {/* SIGNUP FORM */}
          {authModalMode === 'signup' && (
            <form onSubmit={handleSignup} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#C4C4D4]">Username</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#707085] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={e => setUsername(e.target.value)}
                      placeholder="otaku_slayer"
                      className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#181823] border border-white/10 focus:border-[#F01428] text-sm text-white placeholder-[#646478] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#C4C4D4]">Display Name</label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={e => setDisplayName(e.target.value)}
                    placeholder="Tanjiro Kamado"
                    className="w-full h-10 px-3 rounded-xl bg-[#181823] border border-white/10 focus:border-[#F01428] text-sm text-white placeholder-[#646478] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#C4C4D4]">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#707085] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#181823] border border-white/10 focus:border-[#F01428] text-sm text-white placeholder-[#646478] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#C4C4D4]">Password (8+ characters)</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#707085] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className="w-full h-10 pl-9 pr-10 rounded-xl bg-[#181823] border border-white/10 focus:border-[#F01428] text-sm text-white placeholder-[#646478] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(s => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#707085] hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !isConfigured}
                className="w-full h-10 rounded-xl bg-[#F01428] hover:bg-[#D01020] disabled:opacity-50 text-white font-bold text-sm transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-[#F01428]/25"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Create Account</span>
              </button>

              <p className="text-center text-xs text-[#9E9EB2] pt-1">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => setAuthModalMode('login')}
                  className="text-[#F01428] font-bold hover:underline cursor-pointer"
                >
                  Sign In
                </button>
              </p>
            </form>
          )}

          {/* FORGOT PASSWORD FORM */}
          {authModalMode === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-3.5">
              <p className="text-xs text-[#9E9EB2]">
                Enter the email address associated with your account and we will send a password reset link.
              </p>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#707085] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#181823] border border-white/10 focus:border-[#F01428] text-sm text-white placeholder-[#646478] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isSubmitting || !isConfigured}
                className="w-full h-10 rounded-xl bg-[#F01428] hover:bg-[#D01020] disabled:opacity-50 text-white font-bold text-sm transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Send Reset Link</span>
              </button>
              <button
                type="button"
                onClick={() => setAuthModalMode('login')}
                className="w-full text-center text-xs font-semibold text-[#9E9EB2] hover:text-white cursor-pointer"
              >
                Back to Sign In
              </button>
            </form>
          )}

          {/* RESET PASSWORD FORM */}
          {authModalMode === 'reset' && (
            <form onSubmit={handleResetPassword} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#C4C4D4]">New Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#707085] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full h-10 pl-9 pr-10 rounded-xl bg-[#181823] border border-white/10 focus:border-[#F01428] text-sm text-white placeholder-[#646478] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(s => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#707085] hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#C4C4D4]">Confirm Password</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full h-10 px-3 rounded-xl bg-[#181823] border border-white/10 focus:border-[#F01428] text-sm text-white placeholder-[#646478] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-10 rounded-xl bg-[#F01428] hover:bg-[#D01020] disabled:opacity-50 text-white font-bold text-sm transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Update Password</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
