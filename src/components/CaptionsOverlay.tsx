import React, { useMemo } from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from 'remotion';
import { Caption, createTikTokStyleCaptions, TikTokPage } from '@remotion/captions';
import { COLORS, FONTS } from './EvidenceKit';

const SubtitlePage: React.FC<{ page: TikTokPage }> = ({ page }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const currentMs = page.startMs + (frame / fps) * 1000;

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingBottom: height > width ? 260 : 64,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          background: 'rgba(12, 10, 8, 0.84)',
          border: '1px solid rgba(234, 226, 207, 0.2)',
          padding: '12px 26px',
          maxWidth: height > width ? 920 : 1320,
          textAlign: 'center',
          boxShadow: '0 12px 32px rgba(0,0,0,0.65)',
          fontFamily: FONTS.mono,
          fontSize: height > width ? 42 : 34,
          fontWeight: 700,
          lineHeight: 1.35,
          whiteSpace: 'pre-wrap',
        }}
      >
        {page.tokens.map((token, idx) => {
          const active = currentMs >= token.fromMs && currentMs < token.toMs;
          const spoken = currentMs >= token.toMs;
          return (
            <span
              key={`${token.fromMs}-${idx}`}
              style={{
                whiteSpace: 'pre',
                color: active ? '#ffffff' : spoken ? COLORS.paper : 'rgba(234,226,207,0.65)',
                backgroundColor: active ? COLORS.crimson : 'transparent',
                padding: active ? '2px 4px' : 0,
              }}
            >
              {token.text}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export const CaptionsOverlay: React.FC<{ captions: Caption[] }> = ({ captions }) => {
  const { fps } = useVideoConfig();
  const { pages } = useMemo(
    () =>
      createTikTokStyleCaptions({
        captions,
        combineTokensWithinMilliseconds: 1400,
      }),
    [captions]
  );

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 100 }}>
      {pages.map((page, index) => {
        const nextPage = pages[index + 1] ?? null;
        const startFrame = Math.round((page.startMs / 1000) * fps);
        const endFrame = nextPage
          ? Math.round((nextPage.startMs / 1000) * fps)
          : Math.round(((page.startMs + page.durationMs) / 1000) * fps);
        const durationInFrames = Math.max(1, endFrame - startFrame);

        return (
          <Sequence key={index} from={startFrame} durationInFrames={durationInFrames}>
            <SubtitlePage page={page} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
