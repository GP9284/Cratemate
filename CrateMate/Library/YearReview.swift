import Foundation
import SwiftData

/// A look back at one year of plays. Worked out from the plays and records each time, and never saved.
///
/// Ties go to whatever was played most recently, then by name, so they come out the same every time.
struct YearReview {
    /// A record as it was played. It may have been deleted since.
    struct Played {
        let record: Record?
        let title: String
        let artist: String
        let count: Int
    }

    struct Named {
        let name: String
        let count: Int
        /// The records that counted towards it, most played first.
        let records: [Played]
    }

    struct Side {
        let record: Played
        let side: String
        let count: Int
    }

    struct Streak: Equatable {
        let days: Int
        let first: Date
        let last: Date
    }

    enum Card {
        case totals(plays: Int, sides: Int, records: Int, top: [Played])
        case topRecord(Played)
        case topArtist(Named)
        case topGenre(Named)
        case topSide(Side)
        case oneSided([Side], count: Int)
        case busiestMonth(Date, plays: Int)
        case streak(Streak)
        case added(count: Int, top: [Played])
        case unplayed(count: Int, records: [Record])
    }

    /// The fewest plays for "only ever one side" to mean something.
    static let playsForOneSided = 3

    /// Cards with too little to say are left out. A year without plays has none.
    let cards: [Card]

    init(
        year: Int, plays: [Play], records: [Record], calendar: Calendar = .yearReview
    ) {
        guard let dates = calendar.dates(ofYear: year) else {
            cards = []
            return
        }
        let plays = plays.filter { dates.contains($0.date) }
        guard !plays.isEmpty else {
            cards = []
            return
        }

        let groups = Self.ranked(plays.reduce(into: [Key: Group]()) { groups, play in
            groups[Key(play), default: Group(play)].add(play)
        }.map(\.value))
        let played = groups.map(\.played)

        var cards: [Card] = [
            .totals(
                plays: plays.count, sides: plays.reduce(0) { $0 + $1.sides.count },
                records: groups.count, top: Array(played.prefix(4))
            )
        ]
        // With every record played once, there's no favourite to name.
        if let first = played.first, first.count > 1 {
            cards.append(.topRecord(first))
        }
        if let artist = Self.top(groups, names: { [$0.artist] }) {
            cards.append(.topArtist(artist))
        }
        if let genre = Self.top(groups, names: { $0.record?.genres ?? [] }) {
            cards.append(.topGenre(genre))
        }
        if let side = Self.topSide(groups) {
            cards.append(.topSide(side))
        }
        let oneSided = groups.filter { $0.count >= Self.playsForOneSided && $0.sides.count == 1 }
        if !oneSided.isEmpty {
            let sides = oneSided.prefix(4).map { Side(record: $0.played, side: $0.sides.keys.first!, count: $0.count) }
            cards.append(.oneSided(sides, count: oneSided.count))
        }

        let months = Dictionary(grouping: plays) { calendar.dateInterval(of: .month, for: $0.date)!.start }
        if months.count > 1,
           let busiest = months.max(by: { ($0.value.count, $0.key) < ($1.value.count, $1.key) }),
           busiest.value.count > 1 {
            cards.append(.busiestMonth(busiest.key, plays: busiest.value.count))
        }
        if let streak = Self.longestStreak(plays.map(\.date), calendar: calendar), streak.days > 1 {
            cards.append(.streak(streak))
        }

        let added = records.filter { dates.contains($0.dateAdded) }
        if !added.isEmpty {
            let ids = Set(added.map(\.persistentModelID))
            let top = groups.filter { $0.record.map { ids.contains($0.persistentModelID) } ?? false }
            cards.append(.added(count: added.count, top: top.prefix(3).map(\.played)))
        }
        let playedIDs = Set(groups.compactMap { $0.record?.persistentModelID })
        // A record that arrived after the year ended couldn't have been played in it.
        let unplayed = records.filter { $0.dateAdded < dates.upperBound && !playedIDs.contains($0.persistentModelID) }
        if !unplayed.isEmpty {
            // The ones that have been waiting longest.
            let oldest = unplayed.sorted { ($0.dateAdded, $0.title, $0.artist) < ($1.dateAdded, $1.title, $1.artist) }
            cards.append(.unplayed(count: unplayed.count, records: Array(oldest.prefix(6))))
        }
        self.cards = cards
    }

    /// The years with plays, newest first.
    static func years(of plays: [Play], calendar: Calendar = .yearReview) -> [Int] {
        Set(plays.map { calendar.component(.year, from: $0.date) }).sorted(by: >)
    }

    /// The year to tell people about, which is only done in December.
    static func offeredYear(on date: Date, calendar: Calendar = .yearReview) -> Int? {
        calendar.component(.month, from: date) == 12 ? calendar.component(.year, from: date) : nil
    }

    /// Deleted records are told apart by the copies of their names.
    private enum Key: Hashable {
        case record(PersistentIdentifier)
        case deleted(title: String, artist: String)

        init(_ play: Play) {
            self = if let record = play.record {
                .record(record.persistentModelID)
            } else {
                .deleted(title: play.title, artist: play.artist)
            }
        }
    }

    /// One record's plays in the year.
    private struct Group {
        let record: Record?
        let title: String
        let artist: String
        var count = 0
        var last = Date.distantPast
        var sides: [String: Int] = [:]

        init(_ play: Play) {
            record = play.record
            title = play.shownTitle
            artist = play.shownArtist
        }

        mutating func add(_ play: Play) {
            count += 1
            last = max(last, play.date)
            for side in play.sides { sides[side, default: 0] += 1 }
        }

        var played: Played { Played(record: record, title: title, artist: artist, count: count) }
    }

    private static func ranked(_ groups: [Group]) -> [Group] {
        groups.sorted {
            (-$0.count, $1.last, $0.title, $0.artist, $0.record?.dateAdded ?? .distantPast)
                < (-$1.count, $0.last, $1.title, $1.artist, $1.record?.dateAdded ?? .distantPast)
        }
    }

    /// The artist or genre with the most plays, if it had more than one.
    private static func top(_ groups: [Group], names: (Group) -> [String]) -> Named? {
        var found: [String: (name: String, count: Int, last: Date, records: [Played])] = [:]
        // Most played first, so each name is spelled as on its most played record.
        for group in groups {
            var seen: Set<String> = []
            for name in names(group).map(\.trimmed) {
                let key = name.lowercased()
                guard !key.isEmpty, seen.insert(key).inserted else { continue }
                var entry = found[key] ?? (name, 0, .distantPast, [])
                entry.count += group.count
                entry.last = max(entry.last, group.last)
                entry.records.append(group.played)
                found[key] = entry
            }
        }
        let first = found.values.min { (-$0.count, $1.last, $0.name) < (-$1.count, $0.last, $1.name) }
        guard let first, first.count > 1 else { return nil }
        return Named(name: first.name, count: first.count, records: first.records)
    }

    private static func topSide(_ groups: [Group]) -> Side? {
        // `groups` is already in order, which settles ties between records.
        var best: Side?
        for group in groups {
            for (side, count) in group.sides.sorted(by: { $0.key < $1.key }) where count > (best?.count ?? 1) {
                best = Side(record: group.played, side: side, count: count)
            }
        }
        return best
    }

    /// The most days in a row with a play.
    private static func longestStreak(_ dates: [Date], calendar: Calendar) -> Streak? {
        let days = Set(dates.map { calendar.startOfDay(for: $0) }).sorted()
        var best: Streak?
        var first = Date.distantPast, last = Date.distantPast, length = 0
        for day in days {
            // Counted in calendar days, as some are longer than others.
            if calendar.dateComponents([.day], from: last, to: day).day == 1, length > 0 {
                length += 1
            } else {
                first = day
                length = 1
            }
            last = day
            // The later of two equal runs wins.
            if length >= best?.days ?? 0 { best = Streak(days: length, first: first, last: last) }
        }
        return best
    }
}

extension Calendar {
    /// Years, months and days as they are where the phone is, numbered the usual Western way.
    static var yearReview: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        calendar.locale = .current
        return calendar
    }

    /// From the first moment of the year to the first moment of the next.
    func dates(ofYear year: Int) -> Range<Date>? {
        guard let start = date(from: DateComponents(year: year, month: 1, day: 1)),
              let end = date(byAdding: .year, value: 1, to: start) else { return nil }
        return start..<end
    }
}
