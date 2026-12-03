import test from 'node:test';
import assert from 'node:assert/strict';
import { routeChapterScenes } from './scene-router.mjs';

test('routes campaign beats into geographic and battle visuals', () => {
  const scenes = routeChapterScenes({
    format: 'campaign',
    durationFrames: 900,
    beats: [
      { startFrame: 0, text: 'The campaign began.' },
      { startFrame: 90, text: 'The army marched from Rome toward Carthage.' },
      { startFrame: 180, text: 'The generals prepared their forces.' },
      { startFrame: 270, text: 'The scouts reported the opposing lines.' },
      { startFrame: 360, text: 'At the battle, the legions advanced.' },
    ],
  });

  assert.deepEqual(scenes.map((scene) => scene.type), ['mapHud', 'tacticalBattle']);
  assert.equal(scenes[0].arrows.length, 1);
  assert.equal(scenes[1].units.length, 2);
});

test('enforces the Vox cap and never routes unlicensed parallax media', () => {
  const scenes = routeChapterScenes({
    format: 'systems',
    durationFrames: 1800,
    beats: Array.from({ length: 14 }, (_, index) => ({
      startFrame: index * 100,
      text: index % 2 ? 'Trade and tax revenue reached 30 percent.' : 'The economic system changed.',
      image: 'images/unverified.jpg',
    })),
  });

  const voxScenes = scenes.filter((scene) => scene.type === 'voxPaper');
  assert.ok(voxScenes.length > 0);
  assert.ok(voxScenes.length <= Math.floor(14 * 0.15));
  assert.ok(scenes.every((scene) => scene.type !== 'parallaxPainting'));
});

test('falls back to the balanced router for unknown formats', () => {
  const scenes = routeChapterScenes({
    format: 'unknown',
    durationFrames: 600,
    beats: [
      { startFrame: 0, text: 'Context.' },
      { startFrame: 90, text: 'The treaty was announced in 1918.' },
    ],
  });
  assert.equal(scenes[0].type, 'newspaper');
});

test('niche priorities shape scene choices', () => {
  const beats = [
    { startFrame: 0, text: 'The archive opens.' },
    { startFrame: 90, text: 'The leaders made their decision.' },
  ];
  const military = routeChapterScenes({ format: 'campaign', niche: 'military', durationFrames: 900, beats });
  const general = routeChapterScenes({ format: 'campaign', niche: 'general', durationFrames: 900, beats });

  assert.equal(military[0].type, 'tacticalBattle');
  assert.equal(general[0].type, 'mapHud');
});

test('unlicensed parallax falls back to a code-rendered scene', () => {
  const scenes = routeChapterScenes({
    format: 'portrait',
    niche: 'biography',
    durationFrames: 900,
    beats: [
      { startFrame: 0, text: 'The archive opens.' },
      { startFrame: 90, text: 'A young ruler begins his reign.' },
    ],
  });

  assert.equal(scenes.length, 1);
  assert.equal(scenes[0].type, 'fullBleed');
});

test('rejects unknown niches instead of silently routing them', () => {
  assert.throws(
    () => routeChapterScenes({ beats: [{ startFrame: 90, text: 'A treaty.' }], durationFrames: 600, niche: 'unknown' }),
    /Unknown niche/
  );
});
