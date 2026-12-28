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

    var name: String {
        switch self {
        case .mint: String(localized: "Mint (M)")
        case .nearMint: String(localized: "Near mint (NM)")
        case .veryGoodPlus: String(localized: "Very good plus (VG+)")
        case .veryGood: String(localized: "Very good (VG)")
        case .goodPlus: String(localized: "Good plus (G+)")
        case .good: String(localized: "Good (G)")
        case .fair: String(localized: "Fair (F)")
        case .poor: String(localized: "Poor (P)")
        case .generic: String(localized: "Generic sleeve")
        case .noSleeve: String(localized: "No sleeve")
        }
    }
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
