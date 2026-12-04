import React from 'react';
import { ReactionsBar } from './ReactionsBar';

interface AnimeReactionsSectionProps {
  animeId: string;
}

export const AnimeReactionsSection: React.FC<AnimeReactionsSectionProps> = ({ animeId }) => (
  <ReactionsBar
    scope="anime"
    targetId={animeId}
    animeId={animeId}
    heading="Anime Reactions"
    subtitlePrompt="Sign in to save your reaction for this anime"
  />
);
