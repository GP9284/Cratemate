# CrateMate web app

CrateMate as a web app. You can look through your records as a crate, a shelf or a wall, group them into your own crates, search and filter them, add records by barcode, photo or search, choose which version you have, and photograph the sleeve, inside and out, and the vinyl. Each record can have a star rating, its condition and its median value, and you can note each time you play it. Pulling a record out lets you slide the vinyl out of its sleeve. Swiping right goes back.

## Put it on your iPhone or iPad

1. In the repository on GitHub, open **Settings → Pages** and set **Source** to **GitHub Actions**. This is only needed once.
2. Merge to `main`. The **Web app** workflow tests the app and publishes it. If it ran before step 1, open it under **Actions** and choose **Run workflow**.
3. Open the published address in Safari, tap **Share**, then **Add to Home Screen**.

Open CrateMate from the Home Screen before adding records. Safari and the Home Screen app don't share what they've saved.

## Where records are kept

Only on the device, in the browser's own database. Your library is never uploaded. Deleting the app from the Home Screen can delete the records, so save a backup from the **⋯** menu now and then, to iCloud Drive for instance. Restoring one also copies records to another device.

A backup holds your records, photos, crates, plays and settings: the view, the sort order, the currency, whether values are hidden and your Discogs folder choices. The Discogs token is left out, as anyone with the file could use it, so connect again after restoring on a new device. Apple doesn't say that the iPhone's own iCloud Backup keeps a web app's data, so don't count on it.

## Looking records up

Barcodes, searches, the words read from a photo and, to find genres and artwork, artists and titles are sent to [MusicBrainz](https://musicbrainz.org), and covers come from the [Cover Art Archive](https://coverartarchive.org). Both are free and need no account. Pictures stay on the device.

Searching by photo reads the words on the sleeve or label. It doesn't recognise artwork, so a cover with no words on it won't be found.

With Discogs connected, a barcode is sent there first, as it knows more vinyl pressings. Picking one fills in its details, songs and picture from that release, and its price can then be looked up. **Search MusicBrainz** is there if yours isn't among them, and it's asked anyway when Discogs has none. Each result says what colour its vinyl is, with a dot of it, where Discogs or MusicBrainz says. Many don't, and black ones usually aren't marked, so those read **Vinyl colour not listed**.

## Artwork

Records from your Discogs collection show your copy's picture, straight from Discogs' image server. With Discogs connected, other records use the picture of the pressing that matches them there. Discogs lets these be shown but not downloaded, so they aren't kept in the app or its backups, may not show without a connection, can't go on the cards you share and aren't counted when sorting by colour.

Otherwise, a record with no picture of its sleeve is given one from the Cover Art Archive when the app is open and online. It tries the pressing the record is known to be, then its barcode, then any album of the same name, so words such as "Remastered" and the numbers Discogs adds to artists don't get in the way. A record that nothing was found for is asked about again after a month, or once its artist or title changes. One whose picture you removed is left without.

**Find artwork**, when adding or editing a record, shows the pictures there are: Discogs' first, then the archive's, the pressings most like yours first. Tap the one that matches your sleeve. A photo of your own can always replace it.

## The look

The colours, the wooden crate, the lettered titles and the divider tabs that switch views all come from the app's icon. The tokens are at the top of `app/style.css`. Records with no picture get one of the icon's sleeve colours, and the header and crate stay the same in light and dark.

In the crate view the sleeves stand in a box, seen from a little above. Drag down or flick to tip them forward one after another, and drag up to stand them back.

In the shelf view they stand upright along a wooden shelf. Drag or flick sideways, and each turns out to face you as you get to it. The others show their edges, in the colour of their covers.

## Crates and filters

Tap the **Library** title to choose what's shown: all your records or one of your crates, narrowed by artist, genre, decade, format, rating or never played. These combine, work in all three views and with search, and are forgotten when the app closes.

Swipe sideways in the library to turn to the next crate and back: all your records come first, then your crates in their order, and each keeps your place. In the shelf view, where sideways moves through the covers, swipe across the top of the screen.

A crate is a group you name, such as favourites or a set for a party, and a record can be in several. Make one there, then tick records into it with **Choose records**, or from the **Crates** buttons on a record's screen. **Edit crates** renames, reorders and deletes them; deleting a crate keeps its records. Backups include crates.

A crate can also fill itself. Name a new crate after an artist in your library and it holds all their records, including ones made with others, such as "Nick Cave & The Bad Seeds" in a Nick Cave crate. Capitals, accents and a leading "The" don't matter. Or give **New crate** an artist, genre, decade, format, rating or **Never played**, or choose those under **Show** and tap **Make a crate of these**. It holds every record that matches, including ones added or rated later, and **Edit crates** changes what goes in. A record's screen names the self-filling crates it's in.

## Genres

Every record has a genre. A record found by barcode, photo or search has it filled in from MusicBrainz, as does one added by hand when MusicBrainz knows the album. Otherwise tap one before saving. Records saved without a genre are looked up when the app is opened, and any with nothing found are listed under **records need a genre** on the library.

Genres are the broad ones Discogs uses, such as Rock or Jazz, so crates treat records from anywhere alike. Finer ones, such as soft rock, are kept too and can be searched for.

Genres come with records imported from Discogs, and can be typed in **Edit** for the others.

## What's new

**What's new**, under the **⋯** button, lists what each release added or changed. The list is in `app/js/releases.js`, and every new feature adds to it.

## Ratings

Tap a star on a record's screen to rate it, and tap the same star again to take the rating away. The library can be sorted by rating, and filtered to leave out records rated lower than you choose.

## What to play?

For when you can't decide. The slot machine button at the top of the library opens three reels of covers. Tap **Spin**, or pull the lever, and they stop on one record, which **Open it** takes out. It doesn't offer the same one twice in a row.

It picks from the crate and filters that are showing. Tap the line under the reels, such as **From all 40 records**, to change them, to a single genre or records you've never played, for instance. With Reduce Motion on, the pick is shown without spinning.

## Plays

**Played it** on a record's screen notes a play of every side, for today. **Choose sides** picks which sides and the day, and a double album has sides A to D once **Number of discs** is set. The library can be sorted by most or recently played, and filtered to the ones never played.

**Play history**, on a record or in Settings, is where plays are changed or deleted. Deleting a record keeps its plays. Backups include them.

## Now playing

**Playing now**, on a record's screen, puts it on: the sleeve stands behind a turntable, the vinyl comes down out of it, turns, and the arm works its way in. A photo of the side is used if there is one, and otherwise the vinyl is drawn with the cover as its label. A seven inch turns at 45 and anything else at 33⅓, unless the format says otherwise, such as `45 RPM`. The **rpm** switch beside the sleeve changes it, and the choice is kept with the record, including in backups.

The app can't hear the music, so where it's got to is timed from when the needle went down. When the songs' lengths are known, the one playing is marked, tapping another moves the needle there, and the arm goes back to its rest at the end of the side. **Flip to side B** turns the record over.

**Turntable**, at the top, changes the deck: the app's own wooden one, or one drawn after a Technics SL-1200, Rega Planar 3, Pro-Ject Debut Carbon EVO, Audio-Technica AT-LP120X or Fluance RT85. The choice is remembered, and kept in backups.

Putting a side on notes it as played. **Don't count side A** takes it off again, and a play already noted with **Played it** isn't counted twice. The screen stays awake while a side plays.

## Tracks

A record's screen lists its songs under the side each is on. They come from MusicBrainz for the pressing chosen, the first time the record is opened, and are then kept. A record added by hand has **Find the track listing**, which uses a pressing of the same album and says so. The listing can be typed or put right in **Edit**, such as `A1. Dreams`.

**Search images**, on a record's screen and by the vinyl in the edit form, opens a web search for pictures of it. A picture saved to Photos can then be added with **Choose photo**.

## Scanning a record

**Scan the whole record**, at the top of **Edit** or **Add record**, opens the camera and goes through the front, the back, the inside and each side of the vinyl, with a square or round guide to line the shot up. Each photo is cut out as it's taken, and can be taken again or adjusted before it's used. Any part can be skipped, and tapping a name goes straight to it, such as the vinyl on its own. **Done** keeps what you've taken. It starts at the first part that has no photo.

The vinyl is cut out as a circle. One photographed at a tilt, which looks oval, is made round again. **Adjust the circle** fits it by hand: drag it into place, set its size, and drag its two dots to the record's edges if it's oval.

Without the camera, or if you'd rather, **Choose photo** does the same for each part.

## The vinyl

Each side can have its own photo, cut to the circle of the disc: A and B, and more for records with more discs. Choose the side under **The vinyl** in **Edit**. On a record's screen, take the vinyl out and tap **Side A**, **Side B** and so on to turn it over. A side with no photo is drawn from the description of the vinyl.

## Back and inside

**Front**, **Back** and **Inside**, under the sleeve on a record's screen, turn it over. A side with no photo offers to add one, which can also be done under **Back and inside** in **Edit**. The front and back are cropped square. Inside can be a gatefold, liner notes, inner sleeves, inserts or the labels, so it takes as many photos as you like, in your order. Each is cropped and straightened to its own shape when all its edges are in the photo and it's on a plain surface. Otherwise, as on a patterned rug or in a close-up of some print, the whole photo is kept, and **Crop or straighten** crops it by hand. A picture printed on a page with little else round it can be taken for the page itself, so check the preview.

Tap the corner button on a photo to see it full screen, swipe between the photos, and pinch or tap twice to read the small print. Backups include them all.

## Sharing a record

**Share**, on a record's screen, makes a card with the cover, title, artist and year, and opens the share sheet. Any other photo of the record can go on it instead. Your rating, the value, your notes and the Discogs link are only added if you switch them on, and are switched off again next time. The card is drawn from scratch, so location and other details hidden in a photo aren't sent.

## Discogs

**Connect Discogs**, under the **⋯** button or on an empty library, takes a personal access token from [your Discogs developer settings](https://www.discogs.com/settings/developers). CrateMate reads your collection and can add to it. It never changes or removes anything that's there. The token stays on the device: it isn't in backups.

**Import my collection** brings in the vinyl, with its grades, notes, rating, genres, the date it was added and its picture. A record already added by hand is matched rather than added twice, and keeps what was typed. A record's screen then shows what Discogs suggests or what copies are for sale at, and takes its songs from the same pressing. Prices aren't saved, as Discogs doesn't allow old ones to be shown.

**Make crates from my folders**, shown if your collection on Discogs has folders of its own, puts each record in a crate named after its folder when you sync. A crate you already have by that name is used. A record only moves when its folder changes on Discogs, so crates you rearrange here stay as you leave them, and a crate you delete isn't made again unless you switch this off and on. Removing the imported records also removes the crates made for them, unless other records are in them.

**Sync now** brings the library up to date afterwards: new records are added and changes made on Discogs are copied over. Anything typed or put right in CrateMate is left as it is, as are your pictures. Records that have left your collection are listed for you to keep or delete, and only when all of the collection arrived. A record deleted in CrateMate isn't brought back unless you ask. For records imported before syncing was added, the first sync only fills gaps.

### Adding to your collection

With Discogs connected, a record you add in CrateMate is added to your collection there too, in Uncategorized. If you picked it from Discogs' barcode results, it goes by itself, as soon as there's a connection. Otherwise the library says **Add “…” to Discogs**: tap it and pick your pressing from those Discogs has, or **Don't add this one**. A copy that's already in your collection there, and not matched to another record here, is linked instead of added again.

For records added before, or with this switched off, there's **Add to my Discogs collection** on a record's screen, and after a sync, a list of the records only in CrateMate under **Connect Discogs**. **Add new records there too**, on the same screen, switches the automatic part off.

Grades, ratings and notes aren't sent, and deleting a record in CrateMate doesn't remove it from Discogs.

A record added by hand shows the same price and **View on Discogs**. It's matched by barcode, then catalogue number, then artist and title, and says which pressing it was matched to, as that may not be the one on the shelf. Without a connection to Discogs, **View on Discogs** searches the website instead.

**Disconnect** keeps the imported records or removes them. Records added by hand, and the play history, always stay.

A sign-in button that sends you to Discogs and back would need a secret key kept on a server, which this app doesn't have.

## Year in review

**Year in review**, under the **⋯** button once a play has been noted, shows a year as cards to swipe through: totals, favourites, the longest run of days, what's new and what's waiting to be played. Any year with plays can be chosen, and a card can be shared as a picture. What anything is worth is never on one. In December the library offers it at the top.

## Condition and value

Each record can have a grade for its vinyl and sleeve, and a median value, shown as about that much with the date it was entered. The value is typed in: Discogs lists the median under Statistics on a record's page, but doesn't give it out to apps, so the editor has a button that searches Discogs for the record. The currency is chosen in Settings, under the **⋯** button. Each value keeps the currency it was entered in, and nothing is converted.

The total for the collection shows under **Library**, with how many records have no value. Different currencies are added up apart.

**Hide values**, under the **⋯** button, leaves out the total, each record's value and Discogs prices, including on the cards you share. Nothing is deleted, and backups still have them.

## Run it on a computer

There's nothing to install or build. In this folder, `npm start` serves the app at http://localhost:8000, and `npm test` runs the tests. They need Python 3 and Node 22.

## Layout

- `app/`: everything that's published
- `artwork/app-icon.jpg`: the picture the icons in `app/icons/` were cut from, with its corners filled in
- `app/js/find-sleeve.js` and `app/js/corners.js`: finding and flattening a sleeve
- `app/js/background.js` and `picture-worker.js`: doing that, and finding a disc, away from the screen so it doesn't freeze
- `app/js/scanner.js`, `app/js/lookup.js` and `app/js/finder.js`: reading a barcode, looking it up and choosing a match
- `app/js/read-words.js` and `app/js/choose-words.js`: reading a photo and picking what to search for
- `app/js/pull-out.js` and `app/js/record-view.js`: pulling a record out and sliding out its vinyl
- `app/js/sleeve.js` and `app/js/photo-viewer.js`: turning the sleeve over, and its photos full screen
- `app/js/crate-list.js` and `crate-screens.js`: the rules for your crates, and choosing what the library shows
- `app/js/genres.js` and `genre-picker.js`: the genres there are, and choosing them
- `app/js/artwork.js`, `art-picker.js` and `backfill.js`: finding pictures of sleeves, choosing one, and looking up what records are missing
- `app/vendor/`: copied from npm. [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) reads barcodes (MIT). [Tesseract.js](https://github.com/naptha/tesseract.js) reads words (Apache 2.0), with its English data. Only the source map links were removed
- `app/js/scan-flow.js`, `framing.js` and `camera.js`: the guided scan and the camera it shares with the barcode reader
- `app/js/value.js`: condition grades, currencies and the Discogs search
- `app/js/plays.js` and `app/js/play-log.js`: the rules for plays, and the screens for noting them
- `app/js/tracks.js` and `app/js/track-list.js`: the songs on each side, and showing them
- `app/js/swipe.js`: swiping right to go back, and sideways to the next crate
- `app/js/backup.js` and `settings.js`: the backup file, and the settings that go in it
- `app/js/share-card.js` and `share-screen.js`: drawing a record's card, and choosing what goes on it
- `app/js/year.js`, `year-card.js` and `year-screen.js`: what's in the year in review, drawing its cards, and showing them
- `app/js/discogs.js`, `discogs-map.js` and `discogs-import.js`: asking Discogs, reading what it says, and importing, syncing and adding
- `app/js/discogs-screen.js`, `discogs-add-screen.js` and `discogs-panel.js`: connecting an account, choosing a pressing to add, and a record's price
- `app/sw.js`: lets the app open offline. New files need adding to its list
- `tests/`: tests for the parts that don't need a browser

Sofia Sans is used under the [SIL Open Font License](app/fonts/OFL.txt).
