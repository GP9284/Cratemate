import Foundation

/// The raw values are saved as the user's choice, so don't change them.
enum LibrarySort: String, CaseIterable {
    case newest
    case artist
    case title
    case year
    case color
    case mostPlayed
    case recentlyPlayed
    case rating

    var name: String {
        switch self {
        case .newest: String(localized: "Newest")
        case .artist: String(localized: "Artist")
        case .title: String(localized: "Title")
        case .year: String(localized: "Year")
        case .color: String(localized: "Colour")
        case .mostPlayed: String(localized: "Most played")
        case .recentlyPlayed: String(localized: "Recently played")
        case .rating: String(localized: "Rating")
        }
    }

    var needsPlays: Bool { self == .mostPlayed || self == .recentlyPlayed }

    /// - Parameter plays: Only used when `needsPlays`.
    func sort(_ records: [Record], plays: PlayTotals = PlayTotals()) -> [Record] {
        switch self {
        case .newest:
            records.sorted { ($0.dateAdded, $1.title) > ($1.dateAdded, $0.title) }
        case .artist:
            Self.sort(records, by: { Self.sortName($0.artist) }) { $0.localizedStandardCompare($1) }
        case .title:
            Self.sort(records, by: { Self.sortName($0.title) }) { $0.localizedStandardCompare($1) }
        case .year:
            // Oldest first. Records without a year go last.
            Self.sort(records, by: { $0.year ?? .max }, compare: Self.compare)
        case .rating:
            // Highest first. Unrated records go last.
            Self.sort(records, by: { -($0.rating?.rawValue ?? 0) }, compare: Self.compare)
        case .color:
            // Records without a cover go last.
            Self.sort(records, by: { $0.cover?.mainColor?.sortPosition ?? .infinity }, compare: Self.compare)
        case .mostPlayed:
            Self.sort(records, by: { -plays.count(for: $0) }, compare: Self.compare)
        case .recentlyPlayed:
            // Records that have never been played go last.
            Self.sort(records, by: { -(plays.lastPlayed($0) ?? .distantPast).timeIntervalSince1970 }, compare: Self.compare)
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

    private static func compare<Value: Comparable>(_ one: Value, _ other: Value) -> ComparisonResult {
        one < other ? .orderedAscending : one > other ? .orderedDescending : .orderedSame
    }

    /// "The Beatles" is found under B.
    private static func sortName(_ name: String) -> String {
        guard let the = name.range(of: "the ", options: [.anchored, .caseInsensitive]) else { return name }
        return String(name[the.upperBound...])
    }
}
