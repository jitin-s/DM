import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  User,
  CheckCircle2,
  AlertCircle,
  Loader2,
  LogOut,
  ShieldAlert,
  Calendar,
  Link2,
} from 'lucide-react';
import { useAuth, saveOAuthReturnPath } from '../../context/AuthContext';
import { getSupabaseClient } from '../../lib/supabaseClient';

export const ProfileModal: React.FC = () => {
  const {
    authState,
    user,
    profile,
    isProfileModalOpen,
    closeProfileModal,
    updateProfile,
    signOut,
  } = useAuth();

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [linkingProvider, setLinkingProvider] = useState<'google' | 'discord' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (profile) {
      setUsername(profile.username);
      setDisplayName(profile.displayName || '');
      setAvatarUrl(profile.avatarUrl || '');
      setFeedback(null);
    }
  }, [profile, isProfileModalOpen]);

  useEffect(() => {
    if (!isProfileModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeProfileModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isProfileModalOpen, closeProfileModal]);

  if (!isProfileModalOpen || authState !== 'LOGGED_IN' || !user || !profile) return null;

  const linkedProviders = new Set(
    (user.identities || []).map((id: any) => String(id.provider || '').toLowerCase())
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      const res = await updateProfile({
        username: username.trim().slice(0, 20),
        displayName: displayName.trim().slice(0, 40) || null,
        avatarUrl: avatarUrl.trim() || null,
      });
      if (res.success) {
        setFeedback({ type: 'success', text: 'Profile saved cleanly!' });
      } else {
        setFeedback({ type: 'error', text: res.error || 'Could not update profile.' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleLinkIdentity = async (provider: 'google' | 'discord') => {
    setFeedback(null);
    setLinkingProvider(provider);
    try {
      const client = await getSupabaseClient();
      if (!client) return;
      saveOAuthReturnPath();
      const { error } = await client.auth.linkIdentity({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        setFeedback({ type: 'error', text: error.message || `Could not link ${provider}.` });
      }
    } catch {
      setFeedback({ type: 'error', text: `Failed to connect ${provider} account.` });
    } finally {
      setLinkingProvider(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[2147483645] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Edit Profile"
      onClick={closeProfileModal}
    >
      <div
        className="w-full max-w-lg bg-[#101018] border border-white/10 rounded-2xl shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 bg-[#161622] border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full overflow-hidden bg-[#1D1D2B] border border-white/15 shrink-0 flex items-center justify-center">
              {(avatarUrl || profile.avatarUrl) ? (
                <img
                  src={avatarUrl || profile.avatarUrl || ''}
                  alt={profile.displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-5 h-5 text-[#9E9EB2]" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-white font-heading">{profile.displayName}</h2>
                {profile.role !== 'user' && (
                  <span className="px-2 py-0.5 rounded bg-[#F01428]/20 text-[#FF5D6E] border border-[#F01428]/30 text-[10px] font-bold uppercase">
                    {profile.role}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#9E9EB2]">@{profile.username}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeProfileModal}
            aria-label="Close profile modal"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-[#F01428] text-[#9E9EB2] hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto custom-scrollbar">
          {feedback && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                feedback.type === 'success'
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  : 'bg-red-500/15 border-red-500/30 text-red-300'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#C4C4D4]">Username (max 20)</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={20}
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#181823] border border-white/10 focus:border-[#F01428] text-sm text-white focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#C4C4D4]">Display Name (optional)</label>
                <input
                  type="text"
                  maxLength={40}
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#181823] border border-white/10 focus:border-[#F01428] text-sm text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#C4C4D4]">External Avatar URL (HTTPS)</label>
              <input
                type="url"
                value={avatarUrl}
                onChange={e => setAvatarUrl(e.target.value)}
                placeholder="https://cdn.example.com/avatar.png"
                className="w-full h-10 px-3 rounded-xl bg-[#181823] border border-white/10 focus:border-[#F01428] text-sm text-white placeholder-[#646478] focus:outline-none"
              />
            </div>

            {profile.createdAt && (
              <div className="flex items-center gap-1.5 text-[11px] text-[#8E8EA4]">
                <Calendar className="w-3.5 h-3.5 text-[#F01428]" />
                <span>
                  Member since{' '}
                  {new Date(profile.createdAt).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full h-10 rounded-xl bg-[#F01428] hover:bg-[#D01020] disabled:opacity-50 text-white font-bold text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Save Profile Changes</span>
            </button>
          </form>

          {/* Secure Account Linking */}
          <div className="pt-4 border-t border-white/[0.08] space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <Link2 className="w-3.5 h-3.5 text-[#F01428]" />
              <span>Linked Sign-In Methods</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(['google', 'discord'] as const).map(provider => {
                const isLinked = linkedProviders.has(provider);
                const label = provider === 'google' ? 'Google' : 'Discord';
                return (
                  <button
                    key={provider}
                    type="button"
                    disabled={isLinked || linkingProvider !== null}
                    onClick={() => handleLinkIdentity(provider)}
                    className={`h-9 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-2 transition-all ${
                      isLinked
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 cursor-default'
                        : 'bg-[#181823] hover:bg-[#222230] border-white/10 text-white cursor-pointer'
                    }`}
                  >
                    {linkingProvider === provider && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isLinked ? `${label} Linked` : `Link ${label}`}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Moderation Queue Link (verified moderators/admins only) + Sign Out */}
          <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            {profile.role === 'admin' || profile.role === 'moderator' ? (
              <Link
                to="/admin"
                onClick={closeProfileModal}
                className="h-9 px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Moderation Panel</span>
              </Link>
            ) : (
              <div />
            )}

            <button
              type="button"
              onClick={signOut}
              className="h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-[#F01428]/20 border border-white/10 hover:border-[#F01428]/40 text-xs font-bold text-[#D4D4E4] hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-[#F01428]" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
