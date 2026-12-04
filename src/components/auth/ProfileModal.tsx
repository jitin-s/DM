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
  Sliders,
  Crown,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import { useAuth, saveOAuthReturnPath } from '../../context/AuthContext';
import { usePreferences, UserProfileSettings } from '../../context/PreferencesContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { AvatarWithFrame, AVATAR_FRAME_OPTIONS } from '../common/AvatarWithFrame';

interface SettingToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const SettingToggleRow: React.FC<SettingToggleRowProps> = ({
  label,
  description,
  checked,
  onChange,
}) => (
  <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-[#161621] border border-white/[0.06] hover:border-white/15 transition-colors cursor-pointer">
    <div className="min-w-0 space-y-0.5">
      <div className="text-xs sm:text-sm font-semibold text-white">{label}</div>
      {description && <p className="text-[11px] text-[#8E8EA4] leading-snug">{description}</p>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors cursor-pointer mt-0.5 ${
        checked ? 'bg-[#F01428] border-[#F01428]' : 'bg-[#262635] border-white/15'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform mt-[1px] ${
          checked ? 'translate-x-4' : 'translate-x-0.5'
        }`}
      />
    </button>
  </label>
);

export const ProfileModal: React.FC = () => {
  const {
    authState,
    user,
    profile,
    isPremium,
    isAdmin,
    isProfileModalOpen,
    closeProfileModal,
    updateProfile,
    signOut,
  } = useAuth();
  const { settings: localSettings, updateSettings } = usePreferences();

  const [activeTab, setActiveTab] = useState<'profile' | 'preferences'>('profile');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [draftSettings, setDraftSettings] = useState<UserProfileSettings>(localSettings);
  const [saving, setSaving] = useState(false);
  const [linkingProvider, setLinkingProvider] = useState<'google' | 'discord' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (profile) {
      setUsername(profile.username);
      setDisplayName(profile.displayName || '');
      setAvatarUrl(profile.avatarUrl || '');
      setDraftSettings(profile.settings || localSettings);
      setFeedback(null);
    }
  }, [profile, isProfileModalOpen, localSettings]);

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
      updateSettings(draftSettings);
      const res = await updateProfile({
        username: username.trim().slice(0, 20),
        displayName: displayName.trim().slice(0, 40) || null,
        avatarUrl: avatarUrl.trim() || null,
        settings: draftSettings,
      });
      if (res.success) {
        setFeedback({ type: 'success', text: 'Profile & preferences saved cleanly!' });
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
        className="w-full max-w-xl bg-[#101018] border border-white/10 rounded-2xl shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 bg-[#161622] border-b border-white/[0.08]">
          <div className="flex items-center gap-3 min-w-0">
            <AvatarWithFrame
              avatarUrl={avatarUrl || profile.avatarUrl}
              alt={profile.displayName}
              sizeClass="w-11 h-11"
              iconClass="w-5 h-5 text-[#9E9EB2]"
              isPremium={isPremium}
              frame={draftSettings.avatarFrame}
              showCrown={isPremium}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-black text-white font-heading truncate">{profile.displayName}</h2>
                {isPremium && (
                  <span className="px-2 py-0.5 rounded bg-gradient-to-r from-amber-500/25 to-[#F01428]/25 text-amber-200 border border-amber-400/45 text-[10px] font-black uppercase inline-flex items-center gap-1">
                    <Crown className="w-3 h-3 text-amber-300" />
                    Royal VIP
                  </span>
                )}
                {profile.role !== 'user' && (
                  <span className="px-2 py-0.5 rounded bg-[#F01428]/20 text-[#FF5D6E] border border-[#F01428]/30 text-[10px] font-bold uppercase">
                    {profile.role}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#9E9EB2] truncate">@{profile.username}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeProfileModal}
            aria-label="Close profile modal"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-[#F01428] text-[#9E9EB2] hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="flex gap-1 px-5 pt-3 bg-[#12121A] border-b border-white/[0.06]">
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'profile'
                ? 'border-[#F01428] text-white'
                : 'border-transparent text-[#8E8EA4] hover:text-white'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Profile & Account</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('preferences')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'preferences'
                ? 'border-[#F01428] text-white'
                : 'border-transparent text-[#8E8EA4] hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Player & Privacy Settings</span>
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[76vh] overflow-y-auto custom-scrollbar">
          {(isPremium || isAdmin) && (
            <div className="p-3.5 rounded-xl bg-gradient-to-r from-amber-500/15 via-[#F01428]/10 to-amber-500/15 border border-amber-400/35 space-y-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-amber-200">
                <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  Warm Greetings, {isAdmin ? 'Honorable Administrator' : 'Royal VIP'} {profile.displayName}
                </span>
              </div>
              <p className="text-[11px] text-[#E4E4F0] leading-relaxed">
                Your Google-verified DevilMotion Royal VIP Sanctuary is active — 100% ad-free streaming across all platforms, enhanced cinema controls, extended history, and exclusive frames.
              </p>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {[
                  '100% Ad-Free',
                  'Exclusive Avatar Frames',
                  'Cinema Focus Mode',
                  '100 History Slots',
                  ...(isAdmin ? ['Admin Stewardship'] : ['Priority VIP Stream']),
                ].map(perk => (
                  <span
                    key={perk}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/35 border border-amber-400/25 text-[10px] font-semibold text-amber-200"
                  >
                    <ShieldCheck className="w-3 h-3 text-emerald-400" />
                    {perk}
                  </span>
                ))}
              </div>
            </div>
          )}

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

          <form onSubmit={handleSave} className="space-y-4">
            {activeTab === 'profile' ? (
              <>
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

                {isPremium && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                      <span>Exclusive VIP Avatar Frames</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {AVATAR_FRAME_OPTIONS.map(frameOption => {
                        const selected = (draftSettings.avatarFrame || 'royal_gold') === frameOption.id;
                        return (
                          <button
                            key={frameOption.id}
                            type="button"
                            onClick={() =>
                              setDraftSettings(s => ({ ...s, avatarFrame: frameOption.id }))
                            }
                            className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                              selected
                                ? 'bg-amber-500/15 border-amber-400/60 text-white'
                                : 'bg-[#161621] border-white/[0.06] hover:border-white/20 text-[#C4C4D4]'
                            }`}
                          >
                            <AvatarWithFrame
                              avatarUrl={avatarUrl || profile.avatarUrl}
                              alt={frameOption.label}
                              sizeClass="w-8 h-8"
                              isPremium={true}
                              frame={frameOption.id}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">{frameOption.label}</div>
                              <div className="text-[10px] text-[#8E8EA4] truncate">{frameOption.description}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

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
              </>
            ) : (
              <div className="space-y-3">
                <div className="space-y-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#9E9EB2]">
                    Playback Controls
                  </h3>
                  <SettingToggleRow
                    label="Auto Next"
                    checked={draftSettings.autoNext}
                    onChange={v => setDraftSettings(s => ({ ...s, autoNext: v }))}
                  />
                  <SettingToggleRow
                    label="Auto Play"
                    checked={draftSettings.autoPlay}
                    onChange={v => setDraftSettings(s => ({ ...s, autoPlay: v }))}
                  />
                  <SettingToggleRow
                    label="Auto Skip Intro"
                    checked={draftSettings.autoSkipIntro}
                    onChange={v => setDraftSettings(s => ({ ...s, autoSkipIntro: v }))}
                  />
                  <SettingToggleRow
                    label="Enable DUB"
                    checked={draftSettings.enableDub}
                    onChange={v => setDraftSettings(s => ({ ...s, enableDub: v }))}
                  />
                  <SettingToggleRow
                    label="Play Original Audio"
                    description="If enabled, the player will play original audio by default."
                    checked={draftSettings.playOriginalAudio}
                    onChange={v => setDraftSettings(s => ({ ...s, playOriginalAudio: v }))}
                  />
                </div>

                <div className="p-3 rounded-xl bg-[#161621] border border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-semibold text-white">Language for anime name</span>
                  <div className="inline-flex p-0.5 rounded-lg bg-[#0E0E15] border border-white/10">
                    <button
                      type="button"
                      onClick={() => setDraftSettings(s => ({ ...s, titleLanguage: 'en' }))}
                      className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                        draftSettings.titleLanguage === 'en'
                          ? 'bg-[#F01428] text-white'
                          : 'text-[#8E8EA4] hover:text-white'
                      }`}
                    >
                      English
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftSettings(s => ({ ...s, titleLanguage: 'jp' }))}
                      className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                        draftSettings.titleLanguage === 'jp'
                          ? 'bg-[#F01428] text-white'
                          : 'text-[#8E8EA4] hover:text-white'
                      }`}
                    >
                      Japanese
                    </button>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#9E9EB2]">
                    Community & Profile Privacy
                  </h3>
                  <SettingToggleRow
                    label="Show comments at home"
                    checked={draftSettings.showCommentsAtHome}
                    onChange={v => setDraftSettings(s => ({ ...s, showCommentsAtHome: v }))}
                  />
                  <SettingToggleRow
                    label="Public Watch List"
                    checked={draftSettings.publicWatchlist}
                    onChange={v => setDraftSettings(s => ({ ...s, publicWatchlist: v }))}
                  />
                  <SettingToggleRow
                    label="Public Activities"
                    description="If disabled, your comments and replies won't show on your public profile."
                    checked={draftSettings.publicActivities}
                    onChange={v => setDraftSettings(s => ({ ...s, publicActivities: v }))}
                  />
                  <SettingToggleRow
                    label="Public Friends List"
                    description="If disabled, your friends won't show on your public profile."
                    checked={draftSettings.publicFriendsList}
                    onChange={v => setDraftSettings(s => ({ ...s, publicFriendsList: v }))}
                  />
                  <SettingToggleRow
                    label="Public Frames"
                    description="If disabled, the shop frames you own won't show on your public profile. The frame you wear still shows around your avatar."
                    checked={draftSettings.publicFrames}
                    onChange={v => setDraftSettings(s => ({ ...s, publicFrames: v }))}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full h-10 rounded-xl bg-[#F01428] hover:bg-[#D01020] disabled:opacity-50 text-white font-bold text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Save Profile & Settings</span>
            </button>
          </form>

          {activeTab === 'profile' && (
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
          )}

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
