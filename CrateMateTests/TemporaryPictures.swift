// Temporary: reproduces a crash. Delete this file before merging.
import SwiftData
import Testing
@testable import CrateMate

@MainActor
struct TemporaryPictures {
    private func leaveALibraryUnsaved() throws {
        let container = try ModelContainer(
            for: Record.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        )
        container.mainContext.insert(Record(title: "Dummy", artist: "Portishead"))
    }

    @Test func anUnsavedLibraryThatHasGone() async throws {
        for _ in 0..<20 { try leaveALibraryUnsaved() }
        try await Task.sleep(for: .seconds(20))
    }
}
