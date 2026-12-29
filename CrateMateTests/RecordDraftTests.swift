import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
final class RecordDraftTests {
    private let folder = URL.temporaryDirectory.appending(path: "RecordDraftTests-\(UUID().uuidString)")
    private let container: ModelContainer
    private var context: ModelContext { container.mainContext }

    init() throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        container = try LibraryStore.open(at: folder.appending(path: "library.store"))
    }

    deinit {
        try? FileManager.default.removeItem(at: folder)
    }

    private func draft(title: String = "Dummy", artist: String = "Portishead") -> RecordDraft {
        var draft = RecordDraft()
        draft.title = title
        draft.artist = artist
        return draft
    }

    private func image(_ color: UIColor = .red) async throws -> StoredImage {
        try await StoredImage(compressing: TestImage.jpeg(width: 100, height: 100, color: color))
    }

    @Test func anArtistAndTitleAreEnough() throws {
        #expect(!RecordDraft().canSave)
        #expect(!draft(artist: "  ").canSave)
        #expect(!draft(title: "").canSave)

        let draft = draft(title: " Dummy ", artist: "Portishead\n")
        #expect(draft.canSave)
        try draft.save(to: nil, in: context)

        // A separate context only sees what was really saved.
        let saved = try ModelContext(container).fetch(FetchDescriptor<Record>())
        #expect(saved.map(\.title) == ["Dummy"])
        #expect(saved.map(\.artist) == ["Portishead"])
        #expect(saved.first?.year == nil)
    }

    @Test(arguments: [("", true), ("1994", true), (" 1994 ", true), ("94", false), ("19945", false), ("199x", false)])
    func yearsAreChecked(year: String, isValid: Bool) {
        var draft = draft()
        draft.year = year
        #expect(draft.isYearValid == isValid)
        #expect(draft.canSave == isValid)
    }

    @Test func everyDetailCanBeAddedLater() throws {
        let record = try draft().save(to: nil, in: context)
        var draft = RecordDraft(record)
        draft.year = "1994"
        draft.label = "Go! Beat"
        draft.catalogueNumber = "828 552-1"
        draft.format = "LP"
        draft.newGenre = "Trip Hop"
        draft.notes = "First pressing"
        draft.barcode = "042282852212"
        draft.sleeveCondition = .veryGood
        draft.mediaCondition = .nearMint
        try draft.save(to: record, in: context)

        #expect(record.year == 1994)
        #expect(record.label == "Go! Beat")
        #expect(record.catalogueNumber == "828 552-1")
        #expect(record.format == "LP")
        #expect(record.genres == ["Trip Hop"])
        #expect(record.notes == "First pressing")
        #expect(record.barcode == "042282852212")
        #expect(record.sleeveCondition == .veryGood)
        #expect(record.mediaCondition == .nearMint)
        let count = try context.fetchCount(FetchDescriptor<Record>())
        #expect(count == 1)
    }

    @Test func editingLeavesEverythingElseAlone() async throws {
        let record = try draft().save(to: nil, in: context)
        record.rating = .four
        record.discogsReleaseID = 7
        record.genres = ["Folk, World, & Country"]
        record.mediaConditionCode = "from a newer version"
        record.photos = [Photo(subject: .back, image: try await image())]
        try context.save()

        var draft = RecordDraft(record)
        draft.title = "Third"
        try draft.save(to: record, in: context)

        #expect(record.title == "Third")
        #expect(record.rating == .four)
        #expect(record.discogsReleaseID == 7)
        #expect(record.genres == ["Folk, World, & Country"])
        #expect(record.mediaConditionCode == "from a newer version")
        #expect(record.photos?.map(\.subject) == [.back])
    }

    @Test func genresAreAddedOnce() {
        var draft = draft()
        for genre in ["Jazz", " jazz ", "", "Soul"] {
            draft.newGenre = genre
            draft.addNewGenre()
        }
        #expect(draft.genres == ["Jazz", "Soul"])
        #expect(draft.newGenre.isEmpty)
    }

    @Test func coverCanBeAddedReplacedAndRemoved() async throws {
        let first = try await image(.red), second = try await image(.blue)
        var draft = draft()
        draft.cover = .new(first)
        let record = try draft.save(to: nil, in: context)
        #expect(record.cover?.imageData == first.data)
        let firstID = record.cover?.imageID

        draft = RecordDraft(record)
        draft.cover = .new(second)
        try draft.save(to: record, in: context)
        #expect(record.cover?.imageData == second.data)
        #expect(record.cover?.mainColor == second.mainColor)
        #expect(record.cover?.imageID != firstID)
        #expect(record.photos?.count == 1)

        draft = RecordDraft(record)
        draft.cover = .removed
        try draft.save(to: record, in: context)
        #expect(record.cover == nil)
        let photoCount = try ModelContext(container).fetchCount(FetchDescriptor<Photo>())
        #expect(photoCount == 0)
    }

    @Test func recordsGoInAndOutOfCrates() throws {
        let bristol = Crate(name: "Bristol"), favourites = Crate(name: "Favourites", order: 1)
        context.insert(bristol)
        context.insert(favourites)
        try context.save()

        var draft = draft()
        draft.crateIDs = [bristol.persistentModelID, favourites.persistentModelID]
        let record = try draft.save(to: nil, in: context)
        #expect(Set((record.crates ?? []).map(\.name)) == ["Bristol", "Favourites"])

        draft = RecordDraft(record)
        draft.crateIDs.remove(bristol.persistentModelID)
        try draft.save(to: record, in: context)
        #expect(record.crates?.map(\.name) == ["Favourites"])
        #expect(bristol.records?.isEmpty == true)
    }

    @Test func changesAreNoticed() throws {
        let record = try draft().save(to: nil, in: context)
        let original = RecordDraft(record)
        #expect(RecordDraft(record) == original)

        var changed = original
        changed.newGenre = "J"
        #expect(changed != original)
        changed = original
        changed.cover = .removed
        #expect(changed != original)
    }

    @Test func deletingRemovesTheRecordForGood() async throws {
        var draft = draft()
        draft.cover = .new(try await image())
        try draft.save(to: nil, in: context).deleteFromLibrary(in: context)
        let saved = ModelContext(container)
        let records = try saved.fetchCount(FetchDescriptor<Record>())
        let photos = try saved.fetchCount(FetchDescriptor<Photo>())
        #expect(records == 0)
        #expect(photos == 0)
    }

    /// Draws each screen for real, to catch crashes.
    @Test func screensOpen() throws {
        let container = try ScreenLibrary.make()
        let context = container.mainContext
        let record = try draft().save(to: nil, in: context)
        context.insert(Crate(name: "Bristol"))
        let play = try record.logPlay(of: ["A"], in: context)
        for screen in [
            AnyView(LibraryView()), AnyView(RecordEditor()), AnyView(RecordEditor(record: record)),
            AnyView(RecordView(record: record) {}), AnyView(PlayEditor(record: record)), AnyView(PlayEditor(play: play)),
            AnyView(PlayHistoryView()), AnyView(PlayHistoryView(record: record)), AnyView(ManageCratesView()), AnyView(YearReviewView()), AnyView(ShareRecordView(record: record)), AnyView(ScanView { _ in }), AnyView(SleevePhotosView(record: record)),
        ] {
            let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
            window.rootViewController = UIHostingController(rootView: screen.modelContainer(container))
            window.isHidden = false
            window.layoutIfNeeded()
            let picture = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in
                window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
            }
            #expect(picture.size == window.bounds.size)
            window.isHidden = true
        }
    }
}
