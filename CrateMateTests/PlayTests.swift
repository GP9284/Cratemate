import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
final class PlayTests {
    private let folder = URL.temporaryDirectory.appending(path: "PlayTests-\(UUID().uuidString)")
    private let container: ModelContainer
    private var context: ModelContext { container.mainContext }

    init() throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        container = try LibraryStore.open(at: folder.appending(path: "library.store"))
    }

    deinit {
        try? FileManager.default.removeItem(at: folder)
    }

    private func addRecord(_ title: String = "Dummy", discs: Int = 1) throws -> Record {
        let record = Record(title: title, artist: "Portishead")
        record.discCount = discs
        context.insert(record)
        try context.save()
        return record
    }

    /// What's really been saved.
    private func savedPlays() throws -> [Play] {
        try ModelContext(container).fetch(FetchDescriptor<Play>(sortBy: [SortDescriptor(\.date)]))
    }

    private func date(_ day: Double) -> Date { Date(timeIntervalSince1970: day * 86_400) }

    @Test func sidesMatchTheNumberOfDiscs() throws {
        #expect(try addRecord().sides == ["A", "B"])
        #expect(try addRecord(discs: 3).sides == ["A", "B", "C", "D", "E", "F"])
        #expect(Play.sides(ofDiscs: 0) == ["A", "B"])
        #expect(Play.sides(ofDiscs: 99).last == "T")
        #expect(Play.name(of: ["A"]) == "Side A")
        #expect(Play.name(of: ["A", "B"]) == "Sides A and B")
    }

    @Test func aSittingIsOnePlayOfTheRecordAndOfEachSide() throws {
        let record = try addRecord(discs: 2)
        #expect(RecordDetail.plays(of: record).isEmpty)
        try record.logPlay(of: ["B", "A"], on: date(1), in: context)
        try record.logPlay(of: ["A"], on: date(5), in: context)
        try record.logPlay(of: ["A", "D"], on: date(3), in: context)

        let counts = PlayCounts(of: record)
        #expect(counts.total == 3)
        #expect(counts.last == date(5))
        #expect(counts.sides.map(\.name) == ["A", "B", "C", "D"])
        #expect(counts.sides.map(\.count) == [3, 1, 0, 1])
        #expect(try savedPlays().map(\.sides) == [["A", "B"], ["A", "D"], ["A"]])

        // Sides that were played still count after the discs are corrected.
        record.discCount = 1
        #expect(PlayCounts(of: record).sides.map(\.name) == ["A", "B", "D"])
    }

    @Test func playsCanBeChangedAndUndone() throws {
        let record = try addRecord()
        let play = try record.logPlay(of: ["A", "B"], in: context)
        #expect(record.plays?.count == 1)
        try play.change(date: date(2), sides: ["B"], in: context)
        #expect(try savedPlays().map(\.sides) == [["B"]])
        #expect(try savedPlays().map(\.date) == [date(2)])

        try play.deleteFromHistory(in: context)
        #expect(record.plays?.isEmpty == true)
        #expect(try savedPlays().isEmpty)
    }

    @Test func historyOutlivesTheRecord() throws {
        let record = try addRecord("Dumy")
        try record.logPlay(of: ["A"], in: context)
        // Renamed after it was played.
        record.title = "Dummy"
        try record.deleteFromLibrary(in: context)

        let play = try #require(try savedPlays().first)
        #expect(play.record == nil)
        #expect(play.shownTitle == "Dummy")
        #expect(play.shownArtist == "Portishead")
    }

    @Test func recordsSortAndFilterByPlays() throws {
        let often = try addRecord("Often"), lately = try addRecord("Lately"), never = try addRecord("Never")
        for day in 1...3 { try often.logPlay(of: ["A"], on: date(Double(day)), in: context) }
        try lately.logPlay(of: ["A"], on: date(9), in: context)
        let records = [never, lately, often]
        #expect(LibrarySort.mostPlayed.sort(records).map(\.title) == ["Often", "Lately", "Never"])
        #expect(LibrarySort.recentlyPlayed.sort(records).map(\.title) == ["Lately", "Often", "Never"])

        let filter = LibraryFilter(neverPlayed: true)
        #expect(filter.apply(to: records).map(\.title) == ["Never"])
        #expect(filter.hasChoices && filter.summary == "Never played")
    }

    @Test func historyIsGroupedByMonth() throws {
        let record = try addRecord()
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .gmt
        // 1 March, 5 and 2 February, and 28 January 1970.
        for day in [59.0, 35, 32, 27] { try record.logPlay(of: ["A"], on: date(day), in: context) }
        let plays = try savedPlays().reversed()
        #expect(PlayMonth.group(Array(plays), calendar: calendar).map(\.plays.count) == [1, 2, 1])
    }

    /// Screens stay open while plays come and go.
    @Test func openHistoryFollowsChanges() async throws {
        let library = try ScreenLibrary.make()
        let context = library.mainContext
        let record = Record(title: "Dummy", artist: "Portishead")
        context.insert(record)
        try context.save()

        let scene = try #require(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        let windows = [AnyView(PlayHistoryView()), AnyView(RecordView(record: record) {}), AnyView(LibraryView())].map { screen in
            let window = UIWindow(windowScene: scene)
            window.rootViewController = UIHostingController(rootView: screen.modelContainer(library))
            window.isHidden = false
            return window
        }
        defer { windows.forEach { $0.isHidden = true } }
        try await Task.sleep(for: .milliseconds(200))

        let play = try record.logPlay(of: ["A", "B"], in: context)
        try await Task.sleep(for: .milliseconds(200))
        try play.change(date: date(1), sides: ["A"], in: context)
        try await Task.sleep(for: .milliseconds(200))
        try play.deleteFromHistory(in: context)
        try await Task.sleep(for: .milliseconds(200))
        try record.logPlay(of: ["B"], in: context)
        try record.deleteFromLibrary(in: context)
        #expect(try context.fetchCount(FetchDescriptor<Play>()) == 1)
    }

    @Test func sortingByPlaysIsQuick() throws {
        for index in 0..<1000 {
            let record = Record(title: "Record \(index)", artist: "Artist")
            context.insert(record)
            record.plays = (0..<5).map { Play(date: date(Double(index + $0)), sides: ["A"], title: "", artist: "") }
        }
        try context.save()

        // A new context has nothing loaded, like the app just after opening.
        let fresh = ModelContext(container)
        let records = try fresh.fetch(FetchDescriptor<Record>())
        let first = ContinuousClock().measure { _ = LibrarySort.recentlyPlayed.sort(records) }
        let again = (0..<5).map { _ in ContinuousClock().measure { _ = LibrarySort.recentlyPlayed.sort(records) } }.min()!
        print("Sorting 1,000 records by 5,000 plays took \(first), then \(again)")
        for (name, paths) in [("nothing", []), ("photos", [\.photos]), ("photos and plays", [\.photos, \.plays])] as [(String, [PartialKeyPath<Record>])] {
            let other = ModelContext(container)
            var descriptor = FetchDescriptor<Record>()
            descriptor.relationshipKeyPathsForPrefetching = paths
            var found: [Record] = []
            let fetch = try ContinuousClock().measure { found = try other.fetch(descriptor) }
            let sort = ContinuousClock().measure { _ = LibrarySort.recentlyPlayed.sort(found) }
            print("Sorting 1,000 records fetched with \(name): fetch \(fetch), sort \(sort)")
        }
        #expect(again < .milliseconds(300))
    }

    // Temporary: prints small pictures of the library, to check how it looks.
    @Test func photographTheLibrary() async throws {
        let library = try await SampleLibrary(recordCount: 60)
        ScreenLibrary.keep(library.container)
        let context = library.container.mainContext
        let names = [("Night Ferry", "The Harbour Lights"), ("Slow Machines", "Otto Vale"), ("The Rise and Fall of a Glass Orchard", "Ines Moreau and the Wolves"), ("Concrete Garden", "Block Nine"), ("Low Tide Radio", "Marlow Keys"), ("Paper Tigers", "June"), ("Halfway Moon", "The Quiet Hours")]
        for (index, name) in names.enumerated() {
            let record = Record(title: name.0, artist: name.1)
            record.year = 1970 + index
            record.dateAdded = Date(timeIntervalSince1970: 9e9 - Double(index))
            context.insert(record)
        }
        try context.save()
        let sorted = LibrarySort.newest.sort(try context.fetch(FetchDescriptor<Record>()))
        let scene = try #require(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        let defaults = UserDefaults.standard
        defaults.set("newest", forKey: "librarySort")

        func photograph(_ name: String, _ view: some View, _ style: UIUserInterfaceStyle, _ size: DynamicTypeSize = .large) async throws {
            let window = UIWindow(windowScene: scene)
            window.overrideUserInterfaceStyle = style
            window.rootViewController = UIHostingController(rootView: view
                .dynamicTypeSize(size).modelContainer(library.container).environment(\.thumbnails, library.thumbnails))
            window.makeKeyAndVisible()
            try await Task.sleep(for: .seconds(4))
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            let data = UIGraphicsImageRenderer(bounds: window.bounds, format: format).jpegData(withCompressionQuality: 0.6) { _ in
                window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
            }.base64EncodedString()
            var index = 0, rest = Substring(data)
            while !rest.isEmpty {
                print("PHOTO \(name) \(index) \(rest.prefix(2000)) END")
                rest = rest.dropFirst(2000)
                index += 1
            }
            window.isHidden = true
        }

        let day = 86_400.0
        let played = try #require(sorted.first { $0.title == "Low Tide Radio" })
        played.discCount = 2
        for index in 0..<5 {
            try played.logPlay(of: index % 2 == 0 ? ["A", "B", "C", "D"] : ["A"], on: Date(timeIntervalSinceNow: -Double(index) * 9 * day), in: context)
        }
        for (index, record) in sorted.prefix(12).enumerated() where index % 2 == 0 {
            try record.logPlay(of: ["A", "B"], on: Date(timeIntervalSinceNow: -Double(index) * 4 * day), in: context)
        }
        let sold = Record(title: "Gone But Played", artist: "The Sellers")
        context.insert(sold)
        try sold.logPlay(of: ["B"], in: context)
        try sold.deleteFromLibrary(in: context)
        let real = try #require(sorted.first { $0.cover != nil })
        defaults.set("wall", forKey: "libraryMode")
        try await photograph("1-played", ScrollView { VStack(alignment: .leading) { RecordView(record: played) {}.frame(height: 1200) } }.defaultScrollAnchor(.bottom), .light)
        try await photograph("2-new", RecordView(record: real) {}, .dark)
        try await photograph("3-large", ScrollView { RecordView(record: played) {}.frame(height: 1500) }.defaultScrollAnchor(.bottom), .light, .accessibility3)
        try await photograph("4-history", PlayHistoryView(), .light)
        try await photograph("5-one", PlayHistoryView(record: played), .dark)
        try await photograph("6-choose", PlayEditor(record: played), .light)
        for key in ["libraryMode", "librarySort"] { defaults.removeObject(forKey: key) }
    }
}
