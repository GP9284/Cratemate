import Foundation

/// Which records to show. Choices are combined, so a record has to match all of them.
struct LibraryFilter: Hashable {
    var search = ""
    var genre: String?
    /// The first year, such as 1970.
    var decade: Int?
    var format: String?
    /// Leaves out unrated records, and ones rated lower than this.
    var minimumRating: Rating?
    var neverPlayed = false

    /// Whether anything apart from the search is narrowing the library.
    var hasChoices: Bool { genre != nil || decade != nil || format != nil || minimumRating != nil || neverPlayed }
    var isActive: Bool { hasChoices || !search.trimmed.isEmpty }

    /// The choices as words, such as "Jazz, 1970s".
    var summary: String {
        [
            genre, decade.map(Self.name(ofDecade:)), format, minimumRating.map(Self.name(ofMinimum:)),
            neverPlayed ? String(localized: "Never played") : nil,
        ]
            .compactMap { $0 }.joined(separator: ", ")
    }

    mutating func clearChoices() {
        self = LibraryFilter(search: search)
    }

    /// - Parameter plays: Only used when `neverPlayed` is on.
    func apply(to records: [Record], plays: PlayTotals = PlayTotals()) -> [Record] {
        guard isActive else { return records }
        let search = RecordSearch(search)
        return records.filter { record in
            (genre.map { genre in record.genres.contains { Self.isSame($0, genre) } } ?? true)
                && (decade.map { $0 == record.year.map(Self.decade(of:)) } ?? true)
                && (format.map { Self.isSame(record.format, $0) } ?? true)
                && (minimumRating.map { (record.rating?.rawValue ?? 0) >= $0.rawValue } ?? true)
                && (!neverPlayed || plays.count(for: record) == 0)
                && search.matches(record)
        }
    }

    static func decade(of year: Int) -> Int { year / 10 * 10 }

    static func name(ofDecade decade: Int) -> String {
        String(localized: "\(String(decade))s", comment: "A decade, such as 1970s")
    }

    static func name(ofMinimum rating: Rating) -> String {
        rating == .five ? rating.name : String(localized: "\(rating.name) and up")
    }

    fileprivate static func isSame(_ one: String, _ other: String) -> Bool {
        one.caseInsensitiveCompare(other) == .orderedSame
    }

    /// What there is to choose from.
    struct Choices: Equatable {
        let genres: [String]
        let decades: [Int]
        let formats: [String]
        let hasRatings: Bool

        init(in records: [Record]) {
            hasRatings = records.contains { $0.rating != nil }
            genres = Self.unique(records.flatMap(\.genres))
            decades = Set(records.compactMap(\.year).map(LibraryFilter.decade(of:))).sorted()
            formats = Self.unique(records.map(\.format))
        }

        /// Leaves out blanks, and words that only differ by capitals.
        private static func unique(_ words: [String]) -> [String] {
            var seen: Set<String> = []
            return words.filter { !$0.trimmed.isEmpty && seen.insert($0.lowercased()).inserted }
                .sorted { $0.localizedStandardCompare($1) == .orderedAscending }
        }
    }
}

/// Finds records by artist, title, label and catalogue number.
///
/// Each word can be anywhere, in any order. Case, accents and punctuation
/// don't matter, so "bjork" finds Björk and "acdc" finds AC/DC.
struct RecordSearch {
    private let words: [String]

    init(_ text: String) {
        words = Self.plain(text).split(whereSeparator: \.isWhitespace).map(String.init)
    }

    func matches(_ record: Record) -> Bool {
        guard !words.isEmpty else { return true }
        let text = Self.plain([record.artist, record.title, record.label, record.catalogueNumber].joined(separator: "\n"))
        let letters = Self.withoutPunctuation(text)
        // Catalogue numbers are written with and without spaces.
        let number = Self.withoutPunctuation(Self.plain(record.catalogueNumber)).filter { !$0.isWhitespace }
        return words.allSatisfy { word in
            if text.contains(word) { return true }
            let word = Self.withoutPunctuation(word)
            return !word.isEmpty && (letters.contains(word) || number.contains(word))
        }
    }

    private static func plain(_ text: String) -> String {
        text.folding(options: [.caseInsensitive, .diacriticInsensitive, .widthInsensitive], locale: nil)
    }

    private static func withoutPunctuation(_ text: String) -> String {
        text.filter { $0.isLetter || $0.isNumber || $0.isWhitespace }
    }
}
