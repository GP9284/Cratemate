// The songs on a record's screen, under the side each is on.
import { discogsAccount, releaseDetails } from './discogs.js';
import { lookUpTracks, lookUpTracksFor } from './lookup.js';
import { cleanDiscs } from './plays.js';
import { bySide, discsFor, lengthText } from './tracks.js';
import { h } from './ui.js';

/**
 * A record that says which pressing it is gets its songs straight away. `keep(record)` saves them,
 * so they're only looked up once.
 */
export function trackList(record, keep) {
  const element = h('div', { class: 'tracks' });
  const isOnDiscogs = () => Boolean(record.discogsID && discogsAccount());
  const say = (text, button) => element.replaceChildren(...[
    h('h3', {}, 'Tracks'), h('p', { role: 'status' }, text), button && h('button', { class: 'outline pill', onclick: find }, button),
  ].filter(Boolean));

  async function find() {
    say('Getting the track listing…');
    // Discogs knows the very pressing of anything that came from it.
    const isFromDiscogs = isOnDiscogs();
    const pressing = isFromDiscogs ? record.discogsID : record.musicBrainzID;
    let found;
    try {
      if (isFromDiscogs) found = await releaseDetails(record.discogsID);
      else found = pressing ? await lookUpTracks(pressing) : await lookUpTracksFor(record);
    } catch {
      say('The track listing couldn’t be loaded.', 'Try again');
      return;
    }
    record.tracks = found?.tracks ?? [];
    record.tracksGuessed = !pressing && record.tracks.length > 0;
    record.barcode ||= found?.barcode ?? '';
    record.country ||= found?.country ?? '';
    // So a double album offers all its sides when a play is noted. Another pressing may have a different number.
    if (pressing && record.tracks.length) record.discs = Math.max(cleanDiscs(record.discs), cleanDiscs(found.discs), discsFor(record.tracks));
    draw();
    // Not saving only means they're looked up again next time.
    await keep(record)?.catch(() => {});
  }

  function draw() {
    if (!record.tracks?.length) {
      say('No track listing is known. You can type one in with Edit.');
      return;
    }
    const groups = bySide(record.tracks);
    const isSided = groups.every(({ name }) => name.startsWith('Side'));
    element.replaceChildren(...[
      h('h3', {}, 'Tracks'),
      groups.map(({ name, tracks }) => [
        name && h('h4', {}, name),
        h('ol', {}, tracks.map((track) => h('li', {},
          h('span', { class: 'number' }, track.number), h('span', { class: 'song' }, track.title), h('span', {}, lengthText(track.length))))),
      ]).flat().filter(Boolean),
      !isSided && h('p', {}, 'This listing doesn’t say which side each song is on. You can add that with Edit.'),
      record.tracksGuessed && h('p', {}, 'Taken from a vinyl pressing of this album. Yours may differ.'),
    ].flat().filter(Boolean));
  }

  if (record.tracks) draw();
  else if (record.musicBrainzID || isOnDiscogs()) find();
  else say('Not looked up yet.', 'Find the track listing');
  return element;
}
