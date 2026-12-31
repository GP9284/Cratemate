// Real records for trying the app before adding any. Details are from MusicBrainz.
import { coverFrom, readPhoto } from './images.js';
import { downloadCover } from './lookup.js';
import { newRecord } from './records.js';

const SAMPLES = [
  {
    title: 'Rumours', artist: 'Fleetwood Mac', year: 1977, label: 'Warner Bros. Records', catalogueNumber: 'K 56344',
    format: 'LP', barcode: '', vinyl: '',
    genres: ['Rock'], styles: ['Soft Rock', 'Pop Rock'],
    musicBrainzID: '7ec069c0-4424-3169-8ed0-d5e2473e0e84', albumID: '416bb5e5-c7d1-3977-8fd7-7c9daf6c2be6',
  },
  {
    title: 'The Dark Side of the Moon', artist: 'Pink Floyd', year: 1973, label: 'Harvest', catalogueNumber: 'SHVL 804',
    format: 'LP', barcode: '', vinyl: '',
    genres: ['Rock'], styles: ['Progressive Rock', 'Psychedelic Rock', 'Art Rock'],
    musicBrainzID: 'b84ee12a-09ef-421b-82de-0441a926375b', albumID: 'f5093c06-23e3-404f-aeaa-40f72885ee3a',
  },
  {
    title: 'Kind of Blue', artist: 'Miles Davis', year: 1959, label: 'Columbia', catalogueNumber: 'CL 1355',
    format: 'LP', barcode: '', vinyl: '',
    genres: ['Jazz'], styles: ['Cool Jazz', 'Modal Jazz', 'Hard Bop'],
    musicBrainzID: '79ed3ff2-1b33-3245-8755-947554bc8b3d', albumID: '8e8a594f-2175-38c7-a871-abb68ec363e7',
  },
  {
    title: 'Purple Rain', artist: 'Prince', year: 1984, label: 'Warner Bros. Records', catalogueNumber: '925 110-1',
    format: 'LP', barcode: '07599251101', vinyl: '',
    genres: ['Rock', 'Funk / Soul', 'Pop'], styles: ['Pop Rock', 'Funk'],
    musicBrainzID: '5b39a32b-9654-4534-a260-9bb56fd381c9', albumID: 'b93a7c47-a6d4-33f2-9034-53fdd991f4ba',
  },
  {
    title: 'Nevermind', artist: 'Nirvana', year: null, label: 'Rough Trade', catalogueNumber: '8853579RT50',
    format: 'LP', barcode: '', vinyl: 'Rough Trade exclusive blue/white splatter vinyl',
    genres: ['Rock'], styles: ['Grunge', 'Alternative Rock'],
    musicBrainzID: '9cb6b683-13b2-4931-8a68-1c187e8c5a0a', albumID: '1b022e01-4da6-387b-8658-8678046e4cef',
  },
  {
    title: 'Unknown Pleasures', artist: 'Joy Division', year: 1979, label: 'Factory', catalogueNumber: 'FACT 10',
    format: 'LP', barcode: '', vinyl: '',
    genres: ['Rock'], styles: ['Post-Punk', 'Gothic Rock'],
    musicBrainzID: '8a49a6c0-f5ef-3647-bf78-fa360bd3d6fb', albumID: '42352def-1aab-3000-b548-895ebd869cb6',
  },
  {
    title: 'London Calling', artist: 'The Clash', year: 1979, label: 'CBS', catalogueNumber: 'CBS CLASH 3',
    format: '2 × LP', barcode: '', vinyl: '',
    genres: ['Rock'], styles: ['Punk Rock', 'New Wave'],
    musicBrainzID: '7bec22a0-eb73-4b79-a619-b253d5c2af87', albumID: '8d73e45e-7ca1-3cb4-ae28-6da76196c17c',
  },
  {
    title: 'What’s Going On', artist: 'Marvin Gaye', year: 1971, label: 'Tamla', catalogueNumber: 'TS310',
    format: 'LP', barcode: '', vinyl: '',
    genres: ['Funk / Soul'], styles: ['Soul', 'Smooth Soul', 'Motown'],
    musicBrainzID: 'ba91f9e2-2391-4bbd-9114-c9eff138fd98', albumID: 'c1fa4d2c-ec62-37d5-b01d-6df7f8fd2c90',
  },
  {
    title: 'Pet Sounds', artist: 'The Beach Boys', year: 1966, label: 'Capitol Records', catalogueNumber: 'ST 2458',
    format: 'LP', barcode: '', vinyl: '',
    genres: ['Pop', 'Rock'], styles: ['Baroque Pop', 'Pop Rock', 'Psychedelic Pop'],
    musicBrainzID: '7e8a98c2-5847-43dd-891a-c872a850266c', albumID: 'fdd96703-7b21-365e-bdea-38029fbeb84e',
  },
  {
    title: 'OK Computer', artist: 'Radiohead', year: 1997, label: 'Parlophone', catalogueNumber: 'NODATA 02',
    format: '2 × LP', barcode: '724385522918', vinyl: '',
    genres: ['Rock'], styles: ['Alternative Rock', 'Art Rock'],
    musicBrainzID: '541a0976-ca45-3c0f-89e5-26bc376f58d1', albumID: 'b1392450-e666-3926-a536-22c65f834433',
  },
  {
    title: 'Back to Black', artist: 'Amy Winehouse', year: 2026, label: 'Island', catalogueNumber: '',
    format: '3 × LP', barcode: '199957690102', vinyl: '20th anniversary deluxe clear vinyl',
    genres: ['Funk / Soul', 'Pop'], styles: ['Soul', 'Pop Soul', 'Jazz Pop'],
    musicBrainzID: '822a17ea-99aa-4543-8fa2-1568f7c6d094', albumID: '6eac2e57-ee50-36f8-b0c4-c4c847a2c098',
  },
  {
    title: 'Random Access Memories', artist: 'Daft Punk', year: 2013, label: 'Columbia', catalogueNumber: '88883716861',
    format: '2 × LP', barcode: '888837168618', vinyl: '',
    genres: ['Electronic', 'Funk / Soul'], styles: ['Disco', 'French House'],
    musicBrainzID: '4867ceba-ffe7-40c0-a093-45be6c03c655', albumID: 'aa997ea0-2936-40bd-884d-3af8a0e064dc',
  },
  {
    title: 'Tapestry', artist: 'Carole King', year: 1982, label: 'Epic', catalogueNumber: '19154',
    format: 'LP', barcode: '', vinyl: 'Red vinyl',
    genres: ['Rock', 'Pop'], styles: ['Folk Rock', 'Soft Rock'],
    musicBrainzID: '9901327a-10fb-40ae-8833-6c9fc6463080', albumID: '6e4f39e6-3403-39d7-81c6-8e61a990d509',
  },
  {
    title: 'Blue Lines', artist: 'Massive Attack', year: 1991, label: 'Wild Bunch Records', catalogueNumber: 'WBRLP 1',
    format: 'LP', barcode: '077778622819', vinyl: '',
    genres: ['Electronic'], styles: ['Trip Hop', 'Downtempo', 'Dub'],
    musicBrainzID: '9a27363a-f565-33a3-bb1c-c55b5d24db84', albumID: '8b6f133a-2fdf-3cc2-b84d-1c889adc0939',
  },
];

/** Calls `save(record, pictures)` for each one, and `progress(done, total)`. Returns how many covers couldn't be downloaded. */
export async function addSamples(save, progress) {
  const now = Date.now(), waiting = [...SAMPLES.entries()];
  let done = 0, missing = 0;
  async function work() {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const [index, details] = next;
      const record = { ...newRecord(), ...details, dateAdded: now - index * 1000, isSample: true };
      let cover = null;
      try {
        const blob = await downloadCover({ id: details.musicBrainzID, groupID: details.albumID });
        if (blob) cover = await coverFrom(await readPhoto(blob));
      } catch {
        // The record is still worth having without its picture.
      }
      if (cover) Object.assign(record, { coverID: cover.id, coverColor: cover.color });
      else missing += 1;
      await save(record, cover ? [cover] : []);
      done += 1;
      progress(done, SAMPLES.length);
    }
  }
  // A few at a time, which is quicker without asking too much of a free service.
  await Promise.all([work(), work(), work(), work()]);
  return missing;
}
