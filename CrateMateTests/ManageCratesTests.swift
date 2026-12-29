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

    @Test func newRecordsGoInTheCrateBeingLookedAt() throws {
        let crate = try addCrates("A", "B")[1]
        #expect(RecordEditor.draft(for: nil, in: crate).crateIDs == [crate.persistentModelID])
        #expect(RecordEditor.draft(for: nil, in: nil).crateIDs.isEmpty)

        // Editing leaves a record's crates alone.
        let record = Record(title: "Dummy", artist: "Portishead")
        context.insert(record)
        #expect(RecordEditor.draft(for: record, in: crate).crateIDs.isEmpty)
    }
}
