import SwiftData

/// The record in front, so that switching between views keeps your place.
///
/// Deliberately not observed: it changes while scrolling, and nothing should be redrawn for it.
@MainActor
final class LibraryPlace {
    var recordID: PersistentIdentifier?

    init(recordID: PersistentIdentifier? = nil) {
        self.recordID = recordID
    }

    func index(in records: [Record]) -> Int? {
        guard let recordID else { return nil }
        return records.firstIndex { $0.persistentModelID == recordID }
    }
}
