import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertEpisodeAssetsLicensed,
  collectEpisodeAssetRefs,
  getUnlicensedEpisodeAssets,
} from './asset-licenses.mjs';

test('symbolic sound-effect names are not treated as filesystem assets', () => {
  const episode = {
    items: [{ sfx: 'whoosh' }],
    keyframes: [{ sfx: 'click' }],
  };

  assert.deepEqual(collectEpisodeAssetRefs(episode), []);
});

test('asset paths used for sound effects must be licensed', () => {
  const episode = { items: [{ sfx: 'audio/whoosh.mp3' }] };

  assert.deepEqual(getUnlicensedEpisodeAssets(episode, { assets: [] }), ['public/audio/whoosh.mp3']);
});

test('voiceover cannot be enabled without an explicit media path', () => {
  assert.throws(
    () => assertEpisodeAssetsLicensed({ id: 'test', hasVoiceover: true }, { assets: [] }),
    /voiceoverPath/
  );
});
