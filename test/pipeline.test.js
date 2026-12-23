import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { buildTimeline, estimateDuration } from '../engine/timeline.js';
import { srtTime, toSrt } from '../tools/mix.js';
import { visemesOf } from '../tools/voice.js';
import { loadLibrary, searchLibrary } from '../tools/list-characters.js';
import { countWords, findBlanks } from '../tools/read-script.js';

test('timeline follows voice durations and resolves cues', () => {
  const film = {
    scenes: [
      { id: 's1', leadIn: 1, leadOut: 1, dialogue: [{ id: 'a', text: 'x' }, { id: 'b', text: 'y', pauseBefore: 0.5 }, { id: 'gap', wait: 2 }] },
      { id: 's2', duration: 3 },
    ],
  };
  const { scenes, duration } = buildTimeline(film, { a: 2, b: 1 });
  const { resolve } = scenes[0];
  assert.equal(resolve('a'), 1.25);
  assert.equal(resolve('a.end+0.5'), 3.75);
  assert.equal(resolve('b'), 3.75);
  assert.equal(resolve('end'), 8); // 1 + (0.25+2) + (0.5+1) + (0.25+2) + 1
  assert.equal(resolve('end - 1'), 7);
  assert.equal(resolve(1.5), 1.5);
  assert.equal(resolve(undefined, 4), 4);
  assert.deepEqual([scenes[1].start, duration], [8, 11]);
  assert.throws(() => resolve('missing'), /missing/);
  assert.throws(() => buildTimeline({ scenes: [{ id: 's', dialogue: [{ id: 'a', text: '' }, { id: 'a', text: '' }] }] }), /trùng id/);
  assert.ok(estimateDuration('một hai ba bốn năm sáu bảy tám') > 1.5);
});

test('subtitles are numbered, shifted and cut to the exported range', () => {
  assert.equal(srtTime(3661.0456), '01:01:01,046');
  const lines = [{ start: 1, end: 2, text: 'một' }, { start: 5, end: 6, text: 'hai' }, { start: 9, end: 10, text: 'ba' }];
  assert.equal(toSrt(lines, 4, 8), '1\n00:00:01,000 --> 00:00:02,200\nhai\n');
});

test('visemes: mouth shut in silence, open on sound', () => {
  const samples = Int16Array.from({ length: 24000 }, (_, i) => (i < 12000 ? 0 : 12000 * Math.sin(i / 10)));
  const { duration, open, wide } = visemesOf(samples, 'a');
  assert.equal(duration, 1);
  assert.deepEqual([open.length, wide.length], [24, 24]);
  assert.equal(open[3], 0);
  assert.ok(open[18] > 0.9);
});

test('every library character can be found by a valid, unique id', () => {
  const library = loadLibrary();
  assert.ok(library.length);
  for (const { file, character } of library) {
    assert.match(character.id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(path.basename(file, '.json'), character.id);
    assert.equal(path.basename(path.dirname(file)), character.category);
    for (const field of ['name', 'description']) assert.ok(character[field], `${character.id} thiếu ${field}`);
    assert.ok(character.tags.length, `${character.id} thiếu tags`);
  }
  assert.equal(new Set(library.map((x) => x.character.id)).size, library.length);
  assert.deepEqual(searchLibrary(library, ['phu ong', 'ao']).map((x) => x.character.id).sort(), ['landlord-daughter', 'village-landlord']);
});

test('script reader counts Vietnamese words and finds blanks', () => {
  assert.equal(countWords('Ở làng nọ,\n có chàng Khoai.'), 6);
  assert.deepEqual(findBlanks('Tên: [điền tên] và [bình thường]'), ['[điền tên]']);
});
