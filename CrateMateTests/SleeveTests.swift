import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
struct SleeveTests {
    private let container: ModelContainer
    private var context: ModelContext { container.mainContext }

    init() throws {
        container = try ScreenLibrary.make()
    }

    private func image(_ color: UIColor = .red) async throws -> StoredImage {
        try await StoredImage(compressing: TestImage.jpeg(width: 100, height: 100, color: color))
    }

    private func record(_ subjects: [PhotoSubject]) async throws -> Record {
        let record = Record(title: "Dummy", artist: "Portishead")
        context.insert(record)
        let image = try await image()
        record.add(subjects.map { Scan(subject: $0, image: image) })
        try context.save()
        return record
    }

    /// What's really been saved.
    private func saved() throws -> [SleevePage] {
        let records = try ModelContext(container).fetch(FetchDescriptor<Record>())
        return SleevePage.all(of: try #require(records.first))
    }

    @Test func frontBackInsideAndDiscAreAlwaysOffered() async throws {
        let bare = try await record([])
        #expect(SleeveView.sides(of: bare) == [.front, .back, .inside, .disc])
        bare.add([Scan(subject: .other, image: try await image())])
        try context.save()
        #expect(SleeveView.sides(of: bare) == [.front, .back, .inside, .disc, .other])
    }

    @Test func discPhotosGoBySideAndASideHasOne() async throws {
        let record = try await record([])
        let red = try await image(), blue = try await image(.blue)
        try record.add(
            [Scan(subject: .disc, image: red, discSide: "B"), Scan(subject: .disc, image: red, discSide: "A")],
            replacing: nil, in: context
        )
        let before = SleevePage.all(of: record)
        #expect(before.map(\.title) == ["Disc, side A", "Disc, side B"])

        // Photographed again.
        try record.add([Scan(subject: .disc, image: blue, discSide: "B")], replacing: nil, in: context)
        let after = try saved()
        #expect(after.map(\.id) == before.map(\.id))
        #expect(after[0].imageID == before[0].imageID && after[1].imageID != before[1].imageID)

        // Replacing side B leaves side A alone.
        try record.add([Scan(subject: .disc, image: red, discSide: "B")], replacing: after[1].id, in: context)
        #expect(try saved().map(\.title) == ["Disc, side A", "Disc, side B"])
        #expect(try saved()[0].imageID == before[0].imageID)
    }

    @Test func eachPhotoIsNamedBySide() async throws {
        let record = try await record([.inside, .front, .inside, .back])
        #expect(SleevePage.all(of: record).map(\.title) == ["Front", "Back", "Inside, 1 of 2", "Inside, 2 of 2"])
        #expect(SleeveView.name(of: .back, count: 1) == "Back of the sleeve")
        #expect(SleeveView.name(of: .inside, count: 3) == "Inside of the sleeve, 3 photos")
    }

    @Test func deletingTheCoverPassesItToTheNextFront() async throws {
        let record = try await record([.front, .front, .back])
        let before = SleevePage.all(of: record)
        try record.deletePhoto(before[0].id, in: context)
        #expect(record.cover?.imageID == before[1].imageID)
        #expect(try saved().map(\.imageID) == [before[1].imageID, before[2].imageID])
        #expect(try context.fetchCount(FetchDescriptor<Photo>()) == 2)
    }

    @Test func reorderingFrontsChangesTheCoverAndLeavesOtherSidesAlone() async throws {
        let record = try await record([.front, .back, .front, .inside, .inside])
        let before = SleevePage.all(of: record).map(\.imageID)
        try record.movePhotos(.front, from: [1], to: 0, in: context)
        #expect(record.cover?.imageID == before[1])
        try record.movePhotos(.inside, from: [0], to: 2, in: context)
        #expect(try saved().map(\.imageID) == [before[1], before[0], before[2], before[4], before[3]])
    }

    @Test func replacingKeepsThePhotosPlace() async throws {
        let record = try await record([.front, .inside, .inside])
        let before = SleevePage.all(of: record)
        let blue = try await image(.blue)
        try record.add(
            [Scan(subject: .inside, image: blue), Scan(subject: .back, image: blue)],
            replacing: before[1].id, in: context
        )
        let after = try saved()
        #expect(after.map(\.subject) == [.front, .back, .inside, .inside])
        #expect(after[2].id == before[1].id && after[2].imageID != before[1].imageID)
        #expect(after[3].imageID == before[2].imageID)
    }

    @Test func nothingIsReplacedByAPhotoOfAnotherSide() async throws {
        let record = try await record([.back])
        let before = SleevePage.all(of: record)
        try record.add([Scan(subject: .front, image: try await image(.blue))], replacing: before[0].id, in: context)
        #expect(try saved().map(\.subject) == [.front, .back])
        #expect(try saved()[1].imageID == before[0].imageID)
    }

    /// A screen can be drawn again while a photo it was showing is going.
    @Test func screensStayUpWhileTheirPhotosChange() async throws {
        let record = try await record([.front, .back, .inside, .inside])
        let pages = SleevePage.all(of: record)
        let screens = [
            AnyView(RecordView(record: record) {}), AnyView(SleeveViewer(record: record, start: pages[2].id)),
            AnyView(SleevePhotosView(record: record)),
        ]
        let windows = screens.map { screen in
            let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
            window.rootViewController = UIHostingController(rootView: screen.modelContainer(container))
            window.isHidden = false
            return window
        }
        defer { for window in windows { window.isHidden = true } }
        /// Gives the screens a chance to draw what's changed.
        func redraw() async throws {
            for window in windows { window.layoutIfNeeded() }
            try await Task.sleep(for: .milliseconds(200))
        }

        try await redraw()
        try record.movePhotos(.inside, from: [0], to: 2, in: context)
        try await redraw()
        try record.add([Scan(subject: .back, image: try await image(.blue))], replacing: pages[1].id, in: context)
        try await redraw()
        for page in [pages[2], pages[0], pages[1], pages[3]] {
            try record.deletePhoto(page.id, in: context)
            try await redraw()
        }
        #expect(SleevePage.all(of: record).isEmpty)
    }

    @Test func scanningOneSideEndsAtTheSummary() {
        let sides = ["A", "B"]
        var flow = ScanRequest(step: .back).flow(sides: sides)
        #expect(flow.step == .back && !flow.isSummary)
        flow.moveOn()
        #expect(flow.isSummary)
        #expect(ScanRequest().flow(sides: sides).step == .front)
        #expect(ScanRequest(step: .disc).flow(sides: sides).side == "A")
        #expect(ScanRequest(step: .disc, side: "B").flow(sides: sides).side == "B")
        // A side the record no longer says it has.
        #expect(ScanRequest(step: .disc, side: "C").flow(sides: sides).side == "C")
    }

    @Test func zoomingShowsEveryDetailOfTheSavedPhoto() async throws {
        let large = try await StoredImage(compressing: TestImage.jpeg(width: 3000, height: 1500))
        let record = try await record([])
        record.add([Scan(subject: .inside, image: large)])
        try context.save()
        let store = ThumbnailStore(container: container, folder: .temporaryDirectory.appending(path: UUID().uuidString))
        let page = try #require(SleevePage.all(of: record).first)
        let photo = try #require(await store.fullImage(for: page.imageID))
        #expect(photo.size.width == 3000)

        let view = ZoomingScrollView()
        view.frame = CGRect(x: 0, y: 0, width: 400, height: 800)
        view.show(photo)
        view.layoutIfNeeded()
        #expect(view.imageView.frame.size == CGSize(width: 400, height: 200))
        #expect(view.contentInset.top == 300 && view.contentInset.left == 0)
        #expect(view.maximumZoomScale >= 4)
    }
}
