import React, { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { getSupabaseClient } from '../lib/supabaseClient';
import { useAuth, popOAuthReturnPath } from '../context/AuthContext';

export const AuthCallbackPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { openAuthModal, syncSessionFromClient, refreshProfile } = useAuth();

  useEffect(() => {
    let active = true;
    const isRecovery =
      searchParams.get('type') === 'recovery' ||
      window.location.hash.includes('type=recovery');

    const finalize = async () => {
      const client = await getSupabaseClient();
      if (client) {
        // Check existing session first because detectSessionInUrl:true may already exchange ?code=...
        const { data: existingData } = await client.auth.getSession();
        const code = searchParams.get('code');

        if (!existingData?.session && code) {
          await client.auth.exchangeCodeForSession(code).catch(() => {});
        }

        await syncSessionFromClient().catch(() => {});
        await refreshProfile().catch(() => {});
      }

      if (!active) return;

      const returnTo = popOAuthReturnPath();
      navigate(returnTo, { replace: true });

      if (isRecovery) {
        setTimeout(() => openAuthModal('reset'), 120);
      }
    };

    finalize();
    return () => {
      active = false;
    };
  }, [navigate, openAuthModal, syncSessionFromClient, refreshProfile, searchParams]);

  return (
    <div className="min-h-[65vh] flex flex-col items-center justify-center gap-3 px-4">
      <Loader2 className="w-8 h-8 text-[#F01428] animate-spin" />
      <p className="text-sm font-semibold text-white font-heading">Completing authentication...</p>
      <p className="text-xs text-[#9E9EB2]">Returning you back to DevilMotion.</p>
    </div>
  );
};
