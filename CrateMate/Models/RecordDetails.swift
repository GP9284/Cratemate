import Foundation

/// The grades collectors and Discogs use. The raw values are saved, so don't change them.
enum Condition: String, CaseIterable, Sendable {
    case mint
    case nearMint
    case veryGoodPlus
    case veryGood
    case goodPlus
    case good
    case fair
    case poor
    /// Sleeves only: a plain sleeve, not the original.
    case generic
    /// Sleeves only.
    case noSleeve

    static let mediaGrades: [Condition] = [
        .mint, .nearMint, .veryGoodPlus, .veryGood, .goodPlus, .good, .fair, .poor,
    ]
}

enum Rating: Int, CaseIterable, Sendable {
    case one = 1, two, three, four, five
}

/// An estimate of what a record is worth.
struct Valuation: Equatable, Sendable {
    /// The raw values are saved, so don't change them.
    enum Source: String, Sendable {
        case discogs
        case user
    }

    var amount: Decimal
    /// An ISO 4217 code, such as GBP.
    var currencyCode: String
    var source: Source
    var checkedAt: Date
}
