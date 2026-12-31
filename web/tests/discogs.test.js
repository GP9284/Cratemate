import assert from 'node:assert/strict';
import { test } from 'node:test';
import { artistName, bestRelease, coverAddress, detailsFromRelease, gradeFrom, isChanged, isVinyl, planImport, recordFrom, syncRecord } from '../app/js/discogs-map.js';
import { cleanRecord, newRecord } from '../app/js/records.js';

const item = {
  id: 9, instance_id: 77, rating: 4, date_added: '2024-03-05T10:00:00-08:00',
  basic_information: {
    id: 9, title: 'Purple Rain', year: 1984, genres: ['Funk / Soul'], styles: ['Synth-pop'],
    artists: [{ name: 'Prince', join: 'And' }, { name: 'The Revolution (2)', join: '' }],
    labels: [{ name: 'Warner Bros. Records', catno: '1-25110' }],
    formats: [{ name: 'Vinyl', qty: '1', descriptions: ['LP', 'Album'], text: 'Purple' }],
  },
  notes: [{ field_id: 1, value: 'Near Mint (NM or M-)' }, { field_id: 2, value: 'Generic' }, { field_id: 3, value: 'From Dad' }],
};

test('a collection entry becomes a record', () => {
  const record = recordFrom(item);
  assert.deepEqual(record, {
    title: 'Purple Rain', artist: 'Prince And The Revolution', year: 1984, label: 'Warner Bros. Records', catalogueNumber: '1-25110',
    format: 'LP', discs: 1, vinyl: 'Purple', genres: ['Funk / Soul'], styles: ['Synth-pop'], rating: 4, vinylCondition: 'NM',
    sleeveCondition: '', notes: 'From Dad', dateAdded: Date.parse('2024-03-05T18:00:00Z'), discogsID: 9, discogsInstanceID: 77,
    discogsCover: '',
  });
});

test('unknowns are left empty', () => {
  const record = recordFrom({ instance_id: 1, rating: 0, basic_information: { title: 'X', year: 0, labels: [{ name: 'Not On Label', catno: 'none' }] } });
  assert.deepEqual([record.year, record.catalogueNumber, record.rating, record.format, record.artist], [null, '', null, '', '']);
});

test('only vinyl counts, and a double album is two discs', () => {
  const formats = (...list) => ({ ...item, basic_information: { ...item.basic_information, formats: list } });
  assert.equal(isVinyl(formats({ name: 'CD', qty: '1' })), false);
  const double = recordFrom(formats({ name: 'Vinyl', qty: '2', descriptions: ['LP'] }, { name: 'CD', qty: '1' }));
  assert.deepEqual([double.format, double.discs], ['2 × LP', 2]);
  assert.equal(recordFrom(formats({ name: 'Vinyl', qty: '1', descriptions: ['7"'] })).format, '7-inch');
});

test('names and grades are read as Discogs writes them', () => {
  assert.equal(artistName([{ name: 'A', join: ',' }, { name: 'B', anv: 'Bee', join: '&' }, { name: 'C' }]), 'A, Bee & C');
  assert.deepEqual(['Mint (M)', 'Very Good Plus (VG+)', 'Good (G)', 'Fair (F)', 'Not Graded', undefined].map(gradeFrom), ['M', 'VG+', 'G', 'F', '', '']);
});

test('a release gives its songs, barcode and country', () => {
  const details = detailsFromRelease({
    country: 'US', identifiers: [{ type: 'Matrix / Runout', value: 'x' }, { type: 'Barcode', value: '0 7599-25110 1' }],
    tracklist: [{ type_: 'heading', title: 'Side One', position: '' }, { position: 'A1', title: "Let's Go Crazy", duration: '4:39' }, { position: 'C1', title: 'Bonus', duration: '' }],
  });
  assert.deepEqual(details, {
    tracks: [{ number: 'A1', title: "Let's Go Crazy", length: 279000, disc: 1 }, { number: 'C1', title: 'Bonus', length: null, disc: 2 }],
    barcode: '07599251101', country: 'US',
  });
});

test('importing adds what is new, matches what was typed, and repeats nothing', () => {
  const typed = { ...newRecord(), id: 'hand', artist: 'The Revolution And Prince', title: 'Other' };
  const same = { ...newRecord(), id: 'mine', artist: 'prince and the revolution', title: 'Purple rain!', notes: 'Mine', year: 1985 };
  const cd = { ...item, instance_id: 2, basic_information: { ...item.basic_information, formats: [{ name: 'CD' }] } };
  const secondCopy = { ...item, instance_id: 78 };
  const plan = planImport([item, secondCopy, cd], [typed, same]);
  assert.deepEqual([plan.linked.length, plan.added.length, plan.already, plan.notVinyl], [1, 1, 0, 1]);
  const [linked] = plan.linked, [added] = plan.added;
  assert.deepEqual([linked.id, linked.notes, linked.year, linked.vinylCondition, linked.discogsInstanceID, linked.fromDiscogs], ['mine', 'Mine', 1985, 'NM', 77, false]);
  assert.deepEqual([added.id, added.discogsInstanceID, added.fromDiscogs, added.coverID], ['discogs-78', 78, true, null]);
  const again = planImport([item, secondCopy], [typed, linked, added]);
  assert.deepEqual([again.added.length, again.linked.length, again.already], [0, 0, 2]);
});

test('a different catalogue number is a different pressing, and samples are left alone', () => {
  const other = { ...newRecord(), id: 'other', artist: 'Prince And The Revolution', title: 'Purple Rain', catalogueNumber: 'X9' };
  const sample = { ...newRecord(), id: 's', artist: 'Prince And The Revolution', title: 'Purple Rain', isSample: true };
  const plan = planImport([item], [other, sample]);
  assert.deepEqual([plan.linked.length, plan.added.length], [0, 1]);
});

test('blank Discogs pictures are not fetched', () => {
  const at = (cover_image) => coverAddress({ basic_information: { cover_image } });
  assert.equal(at('https://i.discogs.com/abc.jpeg'), 'https://i.discogs.com/abc.jpeg');
  assert.deepEqual([at('https://st.discogs.com/x/images/spacer.gif'), at(''), at(undefined)], ['', '', '']);
});

test('the Discogs details survive a backup', () => {
  const [record] = planImport([item], []).added;
  assert.deepEqual(cleanRecord(JSON.parse(JSON.stringify(record))), record);
  assert.deepEqual(cleanRecord({ ...record, genres: 'Rock', styles: [1, 'Pop'], discogsID: '9' }).styles, ['Pop']);
});

test('a medley’s songs are listed', () => {
  const { tracks } = detailsFromRelease({ tracklist: [{ type_: 'index', title: 'Medley', position: '', sub_tracks: [{ type_: 'track', position: 'B1a', title: 'One' }] }] });
  assert.deepEqual(tracks.map((track) => track.title), ['One']);
});

test('a record not from Discogs is matched by name, then catalogue number and year', () => {
  const record = { ...newRecord(), artist: 'Fleetwood Mac', title: 'Rumours', catalogueNumber: 'K56344', year: 1977 };
  const result = (id, title, extra = {}) => ({ id, title, ...extra });
  const results = [
    result(1, 'Fleetwood Mac - Rumours Live'), result(2, 'Other Band - Rumours'), result(3, 'Fleetwood Mac - Rumours', { year: '2011' }),
    result(4, 'Fleetwood Mac (2)* - Rumours', { year: '1977', catno: 'K 56344', label: ['Warner Bros. Records'], country: 'UK' }),
  ];
  assert.deepEqual(bestRelease(results, record), { id: 4, about: 'Warner Bros. Records, K 56344, 1977, UK', picture: '' });
  assert.equal(bestRelease(results.slice(0, 2), record), null);
  assert.equal(bestRelease(results.slice(0, 2), record, { isByBarcode: true }).id, 1);
});

test('a sync only changes what still says what Discogs last said', () => {
  const [record] = planImport([item], []).added;
  const changed = { ...recordFrom(item), year: 1985, rating: 5, notes: 'Signed', label: 'Paisley Park' };
  const next = syncRecord({ ...record, rating: 2, notes: '' }, changed);
  assert.deepEqual([next.year, next.label, next.rating, next.notes], [1985, 'Paisley Park', 2, '']);
  assert.ok(isChanged(record, next));
  assert.ok(!isChanged(next, syncRecord(next, changed)));
});

test('what was typed by hand never follows Discogs', () => {
  const typed = { ...newRecord(), id: 'mine', artist: 'Prince And The Revolution', title: 'Purple Rain', year: 1984 };
  const [linked] = planImport([item], [typed]).linked;
  const next = syncRecord(linked, { ...recordFrom(item), title: 'Purple Rain (Deluxe)', year: 2017, label: 'Paisley Park' });
  assert.deepEqual([next.title, next.year, next.label], ['Purple Rain', 1984, 'Paisley Park']);
});

test('one imported before syncing only has its gaps filled', () => {
  const [added] = planImport([item], []).added;
  const old = { ...added, discogsSaw: undefined, notes: 'Changed here', label: '' };
  const next = syncRecord(old, recordFrom(item));
  assert.deepEqual([next.notes, next.label], ['Changed here', 'Warner Bros. Records']);
});

test('a copy taken out and put back is the same record, and other new numbers are not', () => {
  const [added] = planImport([item], []).added;
  const back = planImport([{ ...item, instance_id: 500 }], [added]);
  assert.deepEqual([back.added.length, back.gone.length, back.changed[0].record.id], [0, 0, added.id]);
  assert.equal(syncRecord(added, back.changed[0].details).discogsInstanceID, 500);
  const other = planImport([{ ...item, instance_id: 501, basic_information: { ...item.basic_information, id: 10 } }], [added]);
  assert.deepEqual([other.added.length, other.gone.length], [1, 1]);
});

test('a copy that is no longer listed as vinyl has not been removed', () => {
  const [added] = planImport([item], []).added;
  const plan = planImport([{ ...item, basic_information: { ...item.basic_information, formats: [{ name: 'CD' }] } }], [added]);
  assert.deepEqual([plan.gone.length, plan.changed.length, plan.notVinyl], [0, 0, 1]);
});
