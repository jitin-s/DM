import React, { useState, useEffect, useRef } from 'react';
import { Star, CheckCircle2, AlertCircle, Loader2, LogIn } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

export interface EpisodeRatingStatsData {
  episodeId: string;
  averageRating: number | null;
  totalRatings: number;
  hasRatings: boolean;
  userHasRated: boolean;
  userRating?: number | null;
  unavailable?: boolean;
}

interface EpisodeRatingBoxProps {
  animeId: string;
  episodeId: string;
  episodeNumber: number;
}

export const EpisodeRatingBox: React.FC<EpisodeRatingBoxProps> = ({
  animeId,
  episodeId,
  episodeNumber,
}) => {
  const { authState, user, getAccessToken, openAuthModal } = useAuth();
  const [stats, setStats] = useState<EpisodeRatingStatsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedStar, setSelectedStar] = useState<number>(0);
  const [hoveredStar, setHoveredStar] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const fetchReqRef = useRef(0);

  useEffect(() => {
    if (!episodeId || authState === 'INITIALIZING') return;
    const reqId = ++fetchReqRef.current;

    setStats(null);
    setIsLoading(true);
    setSelectedStar(0);
    setHoveredStar(0);
    setFeedback(null);

    getAccessToken()
      .then(token => api.getEpisodeRatingStats(episodeId, token))
      .then(data => {
        if (reqId !== fetchReqRef.current) return;
        setStats(data);
        if (data.userRating && data.userRating >= 1 && data.userRating <= 5) {
          setSelectedStar(data.userRating);
        }
      })
      .catch(() => {
        if (reqId !== fetchReqRef.current) return;
        setStats({
          episodeId,
          averageRating: null,
          totalRatings: 0,
          hasRatings: false,
          userHasRated: false,
          userRating: null,
          unavailable: true,
        });
      })
      .finally(() => {
        if (reqId === fetchReqRef.current) {
          setIsLoading(false);
        }
      });
  }, [episodeId, user?.id, authState, getAccessToken]);

  const handleSubmit = async () => {
    if (isSubmitting || selectedStar < 1 || selectedStar > 5) return;

    const token = await getAccessToken();
    if (!token) {
      openAuthModal(
        'login',
        {
          type: 'rate',
          animeId,
          episodeId,
          createdAt: Date.now(),
        },
        `Sign in to rate Episode ${episodeNumber}.`
      );
      return;
    }

    const targetEpId = episodeId;
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const res = await api.submitEpisodeRating(animeId, targetEpId, selectedStar, token);
      if (targetEpId !== episodeId) return;

      if (res.code === 'AUTH_REQUIRED') {
        openAuthModal(
          'login',
          { type: 'rate', animeId, episodeId, createdAt: Date.now() },
          'Session expired. Please sign in again to submit your rating.'
        );
        return;
      }

      if (res.success) {
        setStats({
          episodeId: targetEpId,
          averageRating: res.averageRating ?? stats?.averageRating ?? selectedStar,
          totalRatings: res.totalRatings ?? (stats?.totalRatings || 0) + 1,
          hasRatings: true,
          userHasRated: true,
          userRating: res.userRating ?? selectedStar,
        });
        setFeedback({
          type: 'success',
          text: res.message || 'Rating saved to your account',
        });
      } else {
        setFeedback({
          type: 'error',
          text: res.message || 'Unable to submit rating right now. Please try again.',
        });
      }
    } catch {
      setFeedback({
        type: 'error',
        text: 'Network error while submitting your rating. Please try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const serviceUnavailable = Boolean(stats?.unavailable);
  const activePreview = hoveredStar || selectedStar;

  return (
    <div
      id="episode-rating"
      className="bg-[#121218] border border-white/[0.08] rounded-2xl p-4 sm:p-5 shadow-lg space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Left: Heading & Public Rating Display */}
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-white font-heading">
              Rate This Episode
            </h3>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white/[0.05] text-[#9E9EB2] border border-white/[0.06]">
              EP {episodeNumber}
            </span>
          </div>

          {isLoading ? (
            <div className="flex items-center gap-2 pt-0.5 animate-pulse" aria-label="Loading episode rating">
              <div className="h-5 w-16 rounded bg-[#1C1C26]" />
              <div className="h-4 w-28 rounded bg-[#1C1C26]" />
            </div>
          ) : serviceUnavailable ? (
            <p className="text-xs text-[#9E9EB2]">
              Episode ratings are temporarily unavailable. Streaming continues normally.
            </p>
          ) : stats?.hasRatings && stats.averageRating !== null ? (
            <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
              <span className="text-lg font-black text-white font-heading tabular-nums">
                {stats.averageRating.toFixed(1)} <span className="text-xs font-semibold text-[#9E9EB2]">/ 5</span>
              </span>
              <div className="flex items-center gap-0.5" aria-label={`Average rating ${stats.averageRating.toFixed(1)} out of 5`}>
                {[1, 2, 3, 4, 5].map(starVal => {
                  const filled = stats.averageRating! >= starVal - 0.25;
                  const half = !filled && stats.averageRating! >= starVal - 0.75;
                  return (
                    <Star
                      key={starVal}
                      className={`w-4 h-4 ${
                        filled
                          ? 'text-amber-400 fill-amber-400'
                          : half
                          ? 'text-amber-400 fill-amber-400/50'
                          : 'text-[#3A3A4A]'
                      }`}
                    />
                  );
                })}
              </div>
              <span className="text-xs font-semibold text-[#9E9EB2]">
                {stats.totalRatings.toLocaleString()} {stats.totalRatings === 1 ? 'rating' : 'ratings'}
              </span>
            </div>
          ) : (
            <p className="text-xs sm:text-sm text-[#9E9EB2] font-medium pt-0.5">
              Be the first to rate this episode.
            </p>
          )}
        </div>

        {/* Right: Interactive 5-Star Selector + Account Gate */}
        {!serviceUnavailable && (
          <div className="flex flex-wrap items-center gap-3">
            <div
              className="flex items-center gap-0.5 bg-[#191923] px-2 py-1 rounded-xl border border-white/10"
              onMouseLeave={() => setHoveredStar(0)}
              role="radiogroup"
              aria-label="Episode rating selector"
            >
              {[1, 2, 3, 4, 5].map(star => {
                const active = star <= activePreview;
                return (
                  <button
                    key={star}
                    type="button"
                    disabled={isLoading || isSubmitting}
                    onMouseEnter={() => setHoveredStar(star)}
                    onClick={() => {
                      if (!user) {
                        openAuthModal(
                          'login',
                          { type: 'rate', animeId, episodeId, createdAt: Date.now() },
                          `Sign in to rate Episode ${episodeNumber}.`
                        );
                        return;
                      }
                      setSelectedStar(star);
                    }}
                    aria-label={`Rate ${star} out of 5 stars`}
                    aria-checked={selectedStar === star}
                    role="radio"
                    className="p-2 sm:p-1.5 rounded-lg hover:bg-white/[0.06] transition-transform active:scale-95 cursor-pointer disabled:opacity-50 touch-manipulation"
                  >
                    <Star
                      className={`w-5 h-5 sm:w-5 sm:h-5 transition-colors ${
                        active
                          ? 'text-amber-400 fill-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.45)]'
                          : 'text-[#4E4E63] hover:text-amber-300/70'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {selectedStar > 0 && (
              <span className="text-xs font-bold text-amber-400 tabular-nums">
                {selectedStar} / 5
              </span>
            )}

            {user ? (
              <button
                type="button"
                disabled={isLoading || isSubmitting || selectedStar < 1}
                onClick={handleSubmit}
                className="h-9 px-4 rounded-xl bg-[#F01428] hover:bg-[#D01020] disabled:bg-[#232330] disabled:text-[#6C6C80] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:cursor-not-allowed shadow-md shadow-[#F01428]/20 disabled:shadow-none"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...
                  </>
                ) : (
                  <span>{stats?.userHasRated ? 'Update Rating' : 'Submit Rating'}</span>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  openAuthModal(
                    'login',
                    { type: 'rate', animeId, episodeId, createdAt: Date.now() },
                    `Sign in to rate Episode ${episodeNumber}.`
                  )
                }
                className="h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-[#F01428] border border-white/10 hover:border-[#F01428] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In to Rate</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              : feedback.type === 'info'
              ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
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
    </div>
  );
};
