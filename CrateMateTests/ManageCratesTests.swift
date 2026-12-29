import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
struct ManageCratesTests {
    private let container: ModelContainer
    private var context: ModelContext { container.mainContext }

    init() throws {
        container = try ModelContainer(
            for: Record.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        )
    }

    /// What's really been saved, in the order shown.
    private func savedNames() throws -> [String] {
        try ModelContext(container).fetch(FetchDescriptor<Crate>(sortBy: [SortDescriptor(\.order)])).map(\.name)
    }

    private func addCrates(_ names: String...) throws -> [Crate] {
        try names.compactMap { try Crate.add(named: $0, in: context) }
    }

    @Test func newCratesGoLastAndNeedAName() throws {
        _ = try addCrates("Jazz", "  Soul ", "   ")
        #expect(try savedNames() == ["Jazz", "Soul"])
    }

    @Test func cratesCanBeRenamed() throws {
        let crate = try addCrates("Jaz")[0]
        try crate.rename(to: " Jazz ", in: context)
        try crate.rename(to: " ", in: context)
        #expect(try savedNames() == ["Jazz"])
    }

    @Test func cratesCanBeReordered() throws {
        let crates = try addCrates("A", "B", "C")
        try Crate.move(crates, from: [2], to: 0, in: context)
        #expect(try savedNames() == ["C", "A", "B"])
        _ = try addCrates("D")
        #expect(try savedNames() == ["C", "A", "B", "D"])
    }

    @Test func deletingACrateKeepsItsRecords() throws {
        let crates = try addCrates("A", "B")
        let record = Record(title: "Dummy", artist: "Portishead")
        context.insert(record)
        for crate in crates { try crate.setContains(true, record, in: context) }
        try crates[0].deleteFromLibrary(in: context)

        #expect(try savedNames() == ["B"])
        let saved = try ModelContext(container).fetch(FetchDescriptor<Record>())
        #expect(saved.map(\.title) == ["Dummy"])
        #expect(saved.first?.crates?.map(\.name) == ["B"])
    }

    @Test func recordsAreInACrateOnceAndCanBeTakenOut() throws {
        let crate = try addCrates("A")[0]
        let record = Record(title: "Dummy", artist: "Portishead")
        context.insert(record)
        try crate.setContains(true, record, in: context)
        try crate.setContains(true, record, in: context)
        #expect(crate.records?.count == 1)
        try crate.setContains(false, record, in: context)
        #expect(crate.records?.isEmpty == true)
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

        let favourites = try #require(try Crate.add(named: "Favourites", in: context))
        let party = try #require(try Crate.add(named: "Saturday night party set", in: context))
        for record in sorted.prefix(9) { try favourites.setContains(true, record, in: context) }
        defaults.set("crate", forKey: "libraryMode")
        try await photograph("1-crate", LibraryView(crateID: favourites.persistentModelID), .dark)
        try await photograph("2-empty", LibraryView(crateID: party.persistentModelID), .light)
        try await photograph("3-large", LibraryView(crateID: party.persistentModelID), .dark, .accessibility3)
        try await photograph("4-manage", ManageCratesView(), .light)
        try await photograph("5-choose", CrateRecordsView(crate: favourites), .light)
        try await photograph("6-add", RecordEditor(crate: favourites), .light)
        for key in ["libraryMode", "librarySort"] { defaults.removeObject(forKey: key) }
    }
}
