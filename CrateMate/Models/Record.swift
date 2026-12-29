import Foundation
import SwiftData

extension SchemaV1 {
    /// One physical copy of a release. Owning two copies means two records.
    @Model
    final class Record {
        var title: String = ""
        var artist: String = ""
        var year: Int?
        var label: String = ""
        var catalogueNumber: String = ""
        var format: String = ""
        var genres: [String] = []
        var notes: String = ""
        var barcode: String = ""
        /// Decides which sides there are to play.
        var discCount: Int = 1
        var dateAdded: Date = Date.now

        // Stored as plain values so they can be sorted, and so a value written
        // by a newer version of the app is kept. Use the typed properties below.
        var sleeveConditionCode: String?
        var mediaConditionCode: String?
        var ratingStars: Int?

        // Use `valuation`, which keeps these four together.
        private(set) var valueAmount: Decimal?
        private(set) var valueCurrencyCode: String?
        private(set) var valueSourceCode: String?
        private(set) var valueCheckedAt: Date?

        var discogsReleaseID: Int?
        /// Identifies this copy within the user's Discogs collection.
        var discogsInstanceID: Int?

        @Relationship(deleteRule: .cascade, inverse: \Photo.record)
        var photos: [Photo]? = []

        var crates: [Crate]? = []

        /// Plays outlive the record. Use `logPlay` to add one.
        @Relationship(deleteRule: .nullify, inverse: \Play.record)
        var plays: [Play]? = []

        init(title: String, artist: String) {
            self.title = title
            self.artist = artist
            self.dateAdded = .now
        }
    }
}

extension Record {
    /// The first photo of the front of the sleeve.
    var cover: Photo? {
        (photos ?? []).filter { $0.subject == .front }.min { $0.order < $1.order }
    }

    /// Deletes the record and its photos. Its crates and plays are kept.
    func deleteFromLibrary(in context: ModelContext) throws {
        try context.saveOrUndo {
            // The copies are from when it was played, and it may have been renamed since.
            for play in plays ?? [] {
                play.title = title
                play.artist = artist
            }
            context.delete(self)
        }
    }

    var sleeveCondition: Condition? {
        get { sleeveConditionCode.flatMap(Condition.init) }
        set { sleeveConditionCode = newValue?.rawValue }
    }

    var mediaCondition: Condition? {
        get { mediaConditionCode.flatMap(Condition.init) }
        set { mediaConditionCode = newValue?.rawValue }
    }

    /// `nil` means unrated, which is different from a low score.
    var rating: Rating? {
        get { ratingStars.flatMap(Rating.init) }
        set { ratingStars = newValue?.rawValue }
    }

    var valuation: Valuation? {
        get {
            guard let valueAmount, let valueCurrencyCode, let valueCheckedAt,
                  let source = valueSourceCode.flatMap(Valuation.Source.init)
            else { return nil }
            return Valuation(
                amount: valueAmount,
                currencyCode: valueCurrencyCode,
                source: source,
                checkedAt: valueCheckedAt
            )
        }
        set {
            valueAmount = newValue?.amount
            valueCurrencyCode = newValue?.currencyCode
            valueSourceCode = newValue?.source.rawValue
            valueCheckedAt = newValue?.checkedAt
        }
    }
}
