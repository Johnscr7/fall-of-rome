import React from 'react';
import { CalculateMetadataFunction, Composition } from 'remotion';
import { DocumentaryEngine, EpisodeData } from './DocumentaryEngine';
import fallOfRome from './data/fallOfRome.json';
import { generatedChapters } from './data/generatedRegistry';

const defaultEpisode = fallOfRome as EpisodeData;

type DocumentaryProps = {
  episode?: EpisodeData;
} & Partial<EpisodeData>;

const resolveEpisode = (props: DocumentaryProps): EpisodeData => {
  if (Array.isArray(props.items) && Array.isArray(props.keyframes)) {
    const { episode: _ignored, ...episodeFields } = props;
    void _ignored;
    return episodeFields as EpisodeData;
  }
  if (props.episode && Array.isArray(props.episode.items)) {
    return props.episode;
  }
  return defaultEpisode;
};

const calculateEpisodeMetadata: CalculateMetadataFunction<{ episode: EpisodeData }> = ({ props }) => {
  const episode = resolveEpisode(props as unknown as DocumentaryProps);
  const fps = episode.fps || 30;
  const durationSeconds = episode.durationSeconds || 40;
  return {
    durationInFrames: Math.max(1, Math.ceil(durationSeconds * fps)),
    fps,
    width: episode.width || 1920,
    height: episode.height || 1080,
    props: { episode },
  };
};

const calculateShortsMetadata: CalculateMetadataFunction<{ episode: EpisodeData }> = ({ props }) => {
  const ep = resolveEpisode(props as unknown as DocumentaryProps);
  const fps = ep.fps || 30;
  const sec = Math.min(45, ep.durationSeconds || 40);
  return { durationInFrames: Math.max(1, Math.ceil(sec * fps)), fps, width: 1080, height: 1920, props: { episode: ep } };
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id={defaultEpisode.id}
        component={DocumentaryEngine}
        durationInFrames={defaultEpisode.durationSeconds * defaultEpisode.fps}
        fps={defaultEpisode.fps}
        width={1920}
        height={1080}
        defaultProps={{ episode: defaultEpisode }}
      />
      <Composition
        id="DocumentaryChapter"
        component={DocumentaryEngine}
        durationInFrames={defaultEpisode.durationSeconds * defaultEpisode.fps}
        fps={defaultEpisode.fps}
        width={1920}
        height={1080}
        defaultProps={{ episode: defaultEpisode }}
        calculateMetadata={calculateEpisodeMetadata}
      />
      {generatedChapters.map((chapter) => (
        <Composition
          key={chapter.id}
          id={chapter.id}
          component={DocumentaryEngine}
          durationInFrames={Math.max(1, Math.ceil((chapter.durationSeconds || 40) * (chapter.fps || 30)))}
          fps={chapter.fps || 30}
          width={chapter.width || 1920}
          height={chapter.height || 1080}
          defaultProps={{ episode: chapter }}
          calculateMetadata={calculateEpisodeMetadata}
        />
      ))}
      <Composition id="DocumentaryShorts" component={DocumentaryEngine} durationInFrames={1350} fps={30} width={1080} height={1920} defaultProps={{ episode: defaultEpisode }} calculateMetadata={calculateShortsMetadata} />
    </>
  );
};
