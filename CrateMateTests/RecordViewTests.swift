import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
struct RecordViewTests {
    private let container: ModelContainer
    private var context: ModelContext { container.mainContext }

    init() throws {
        container = try ModelContainer(
            for: Record.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        )
    }

    @Test func emptyDetailsAreHidden() throws {
        let record = Record(title: "Dummy", artist: "Portishead")
        context.insert(record)
        #expect(RecordDetail.all(for: record).isEmpty)

        record.label = "Go! Beat"
        record.genres = ["Trip hop", "Electronic"]
        record.mediaCondition = .nearMint
        let second = Crate(name: "Second", order: 1), first = Crate(name: "First", order: 0)
        record.crates = [second, first]
        #expect(RecordDetail.all(for: record).map(\.value) == [
            "Near mint (NM)", "Go! Beat", "Trip hop, Electronic", "First, Second",
        ])
    }

    @Test func recordsMoveBetweenCrates() throws {
        let crates = try ["A", "B", "C"].compactMap { try Crate.add(named: $0, in: context) }
        let record = Record(title: "Dummy", artist: "Portishead")
        context.insert(record)
        try record.setCrates([crates[0].persistentModelID, crates[1].persistentModelID], in: context)
        try record.setCrates([crates[1].persistentModelID, crates[2].persistentModelID], in: context)

        let saved = try ModelContext(container).fetch(FetchDescriptor<Record>())
        #expect(Set((saved.first?.crates ?? []).map(\.name)) == ["B", "C"])
        #expect(crates[0].records?.isEmpty == true)
    }

    // Temporary: prints small pictures of the library, to check how it looks.
    @Test func photographTheLibrary() async throws {
        let library = try await SampleLibrary(recordCount: 60)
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

        let full = try #require(sorted.first { $0.title.hasPrefix("The Rise") })
        full.mediaCondition = .veryGoodPlus
        full.sleeveCondition = .nearMint
        full.label = "Tall Pine"
        full.catalogueNumber = "TP 014"
        full.format = "LP"
        full.genres = ["Folk", "Dream pop"]
        full.notes = "Bought in Leeds. Light mark on side B, plays fine."
        try context.save()
        let favourites = try #require(try Crate.add(named: "Favourites", in: context))
        try favourites.setContains(true, full, in: context)
        let real = try #require(sorted.first { $0.cover != nil })
        let bare = try #require(sorted.first { $0.title == "Low Tide Radio" })
        defaults.set("crate", forKey: "libraryMode")
        try await photograph("1-full", LibraryView(opened: full), .light)
        try await photograph("2-real", LibraryView(opened: real), .dark)
        try await photograph("3-bare", LibraryView(opened: bare), .dark)
        try await photograph("4-large", RecordView(record: full) {}, .light, .accessibility3)
        try await photograph("5-crates", Form { CrateToggles(crateIDs: .constant([favourites.persistentModelID])) }, .light)
        try await photograph("6-editor", RecordEditor(record: full), .light)
        for key in ["libraryMode", "librarySort"] { defaults.removeObject(forKey: key) }
    }
}
