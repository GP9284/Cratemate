# CrateMate web app

CrateMate as a web app. You can look through your records as a crate, a cover flow or a wall, search them, add records by scanning a barcode or searching for them, edit and delete them, and photograph a sleeve and have it straightened.

## Put it on your iPhone or iPad

1. In the repository on GitHub, open **Settings → Pages** and set **Source** to **GitHub Actions**. This is only needed once.
2. Merge to `main`. The **Web app** workflow tests the app and publishes it. If it ran before step 1, open it under **Actions** and choose **Run workflow**.
3. Open the published address in Safari, tap **Share**, then **Add to Home Screen**.

Open CrateMate from the Home Screen before adding records. Safari and the Home Screen app don't share what they've saved.

## Where records are kept

Only on the device, in the browser's own database. Your library is never uploaded. Deleting the app from the Home Screen can delete the records, so save a backup from the **⋯** menu now and then. Restoring one also copies records to another device.

## Looking records up

Barcodes and searches are sent to [MusicBrainz](https://musicbrainz.org), and covers come from the [Cover Art Archive](https://coverartarchive.org). Both are free and need no account. The camera's picture stays on the device, and only the number is sent.

## Run it on a computer

There's nothing to install or build. In this folder, `npm start` serves the app at http://localhost:8000, and `npm test` runs the tests. They need Python 3 and Node 22.

## Layout

- `app/`: everything that's published
- `app/js/find-sleeve.js` and `app/js/corners.js`: finding and flattening a sleeve
- `app/js/scanner.js`, `app/js/lookup.js` and `app/js/finder.js`: reading a barcode, looking it up and choosing a match
- `app/vendor/`: [zxing-wasm](https://github.com/Sec-ant/zxing-wasm), which reads barcodes, under the MIT licence. Copied from its npm package unchanged
- `app/sw.js`: lets the app open offline. New files need adding to its list
- `tests/`: tests for the parts that don't need a browser

Sofia Sans is used under the [SIL Open Font License](app/fonts/OFL.txt).
