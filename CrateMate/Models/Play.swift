import Foundation
import SwiftData

extension SchemaV1 {
    /// One sitting with a record. Totals are always counted from these, so
    /// plays logged on two devices are never lost when they sync.
    @Model
    final class Play {
        var date: Date = Date.now
        /// The sides that were played, such as A and B, in order.
        var sides: [String] = []

        // Copies, so history survives if the record is deleted. Use `shownTitle` and `shownArtist`.
        var title: String = ""
        var artist: String = ""

        var record: Record?

        init(date: Date, sides: [String], title: String, artist: String) {
            self.date = date
            self.sides = sides
            self.title = title
            self.artist = artist
        }
    }
}

extension Play {
    /// Deleted. A screen can be drawn once more before it hears about that, and reading
    /// anything saved in a deleted play crashes.
    var isGone: Bool { isDeleted || modelContext == nil }

    var shownTitle: String { record?.title ?? title }
    var shownArtist: String { record?.artist ?? artist }

    /// A and B for one disc, up to D for two, and so on.
    static func sides(ofDiscs count: Int) -> [String] {
        (0..<max(1, min(count, Record.mostDiscs)) * 2).map { String(UnicodeScalar(UInt8(65 + $0))) }
    }

    /// Such as "Side A" or "Sides A and B".
    static func name(of sides: [String]) -> String {
        let list = sides.formatted(.list(type: .and))
        return sides.count == 1 ? String(localized: "Side \(list)") : String(localized: "Sides \(list)")
    }

    func change(date: Date, sides: Set<String>, in context: ModelContext) throws {
        try context.saveOrUndo {
            self.date = date
            self.sides = sides.sorted()
        }
    }

    func deleteFromHistory(in context: ModelContext) throws {
        try context.saveOrUndo {
            record?.plays?.removeAll { $0 === self }
            context.delete(self)
        }
    }
}

extension Record {
    static let mostDiscs = 10

    var sides: [String] { Play.sides(ofDiscs: discCount) }

    @discardableResult
    func logPlay(of sides: Set<String>, on date: Date = .now, in context: ModelContext) throws -> Play {
        let play = Play(date: date, sides: sides.sorted(), title: title, artist: artist)
        try context.saveOrUndo {
            context.insert(play)
            plays = (plays ?? []) + [play]
        }
        return play
    }
}

/// How often a record has been played.
struct PlayCounts: Equatable {
    struct Side: Equatable {
        let name: String
        let count: Int
    }

    /// Playing several sides in one sitting is one play.
    let total: Int
    let last: Date?
    /// Every side the record has, and any others that were played.
    let sides: [Side]

    init(of record: Record) {
        let plays = (record.plays ?? []).filter { !$0.isGone }
        total = plays.count
        last = plays.map(\.date).max()
        var counts = Dictionary(uniqueKeysWithValues: record.sides.map { ($0, 0) })
        for side in plays.flatMap(\.sides) { counts[side, default: 0] += 1 }
        sides = counts.sorted { $0.key < $1.key }.map { Side(name: $0.key, count: $0.value) }
    }
}
