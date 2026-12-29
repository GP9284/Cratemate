import Foundation

/// The raw values are saved as the user's choice, so don't change them.
enum LibrarySort: String, CaseIterable {
    case newest
    case artist
    case color

    var name: String {
        switch self {
        case .newest: String(localized: "Newest")
        case .artist: String(localized: "Artist")
        case .color: String(localized: "Colour")
        }
    }

    func sort(_ records: [Record]) -> [Record] {
        switch self {
        case .newest:
            records.sorted { ($0.dateAdded, $1.title) > ($1.dateAdded, $0.title) }
        case .artist:
            Self.sort(records, by: { Self.sortName($0.artist) }) { $0.localizedStandardCompare($1) }
        case .color:
            // Records without a cover go last.
            Self.sort(records, by: { $0.cover?.mainColor?.sortPosition ?? .infinity }) {
                $0 < $1 ? .orderedAscending : $0 > $1 ? .orderedDescending : .orderedSame
            }
        }
    }

    /// Works out each record's key once, and settles ties by title.
    private static func sort<Key>(
        _ records: [Record], by key: (Record) -> Key, compare: (Key, Key) -> ComparisonResult
    ) -> [Record] {
        records.map { (record: $0, key: key($0), title: $0.title) }
            .sorted {
                switch compare($0.key, $1.key) {
                case .orderedAscending: true
                case .orderedDescending: false
                case .orderedSame: $0.title.localizedStandardCompare($1.title) == .orderedAscending
                }
            }
            .map(\.record)
    }

    /// "The Beatles" is found under B.
    private static func sortName(_ artist: String) -> String {
        guard let the = artist.range(of: "the ", options: [.anchored, .caseInsensitive]) else { return artist }
        return String(artist[the.upperBound...])
    }
}
