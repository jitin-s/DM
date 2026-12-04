import React from 'react';
import { ReactionsBar } from './ReactionsBar';

interface EpisodeReactionsSectionProps {
  animeId: string;
  episodeId: string;
  episodeNumber: number;
}

export const EpisodeReactionsSection: React.FC<EpisodeReactionsSectionProps> = ({
  animeId,
  episodeId,
  episodeNumber,
}) => (
  <ReactionsBar
    key={episodeId}
    scope="episode"
    targetId={episodeId}
    animeId={animeId}
    heading={`Episode ${episodeNumber} Reactions`}
    subtitlePrompt="Sign in to react to this episode"
  />
);
