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
}
