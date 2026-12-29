import UIKit

/// Where someone is in photographing a record: front, back, the inside of the sleeve, each
/// side of the disc, then a look at what was taken.
struct ScanFlow {
    enum Step: Int, CaseIterable {
        case front
        case back
        /// Gatefolds, inner sleeves, inserts and labels. There can be several.
        case inside
        /// The record itself, one side at a time.
        case disc

        var subject: PhotoSubject {
            switch self {
            case .front: .front
            case .back: .back
            case .inside: .inside
            case .disc: .disc
            }
        }

        var name: String {
            switch self {
            case .front: String(localized: "Front")
            case .back: String(localized: "Back")
            case .inside: String(localized: "Inside")
            case .disc: String(localized: "Disc")
            }
        }

        /// The sleeve is square. What's inside can be any shape.
        var isSquare: Bool { self == .front || self == .back }

        init(_ subject: PhotoSubject) {
            self = Self.allCases.first { $0.subject == subject } ?? .inside
        }
    }

    /// The photo a shot was cut from, kept while scanning in case the cut needs moving.
    struct Source {
        enum Crop: Equatable {
            case corners(Corners)
            case disc(DiscShape)
        }

        let original: Data
        var crop: Crop
        /// The edges weren't found, and nobody has set them.
        var isGuess: Bool
    }

    struct Shot: Identifiable {
        let id = UUID()
        let subject: PhotoSubject
        /// Such as A or B. Only for the disc.
        let discSide: String?
        let image: StoredImage
        /// A small copy to show on screen.
        let preview: UIImage
        var source: Source?

        var name: String { discSide.map { String(localized: "Side \($0)") } ?? Step(subject).name }
    }

    /// The sides of the record's discs, such as A and B.
    let sides: [String]
    private(set) var step: Step
    private(set) var shots: [Shot] = []
    /// Taken, and waiting to be used or taken again.
    private(set) var pending: Shot?
    /// Looking over everything before it's saved.
    private(set) var isSummary = false

    private var sideIndex = 0
    /// Set when going back from the summary for one photo.
    private var isRevisiting = false
    private var replacing: Shot.ID?

    init(sides: [String] = ["A", "B"], startingAt step: Step = .front) {
        self.sides = sides.isEmpty ? ["A"] : sides
        self.step = step
    }

    /// The side of the disc being photographed.
    var side: String? { step == .disc ? sides[sideIndex] : nil }

    var title: String { side.map { String(localized: "Side \($0)") } ?? step.name }

    var sidesNotTaken: [String] {
        sides.filter { side in !shots.contains { $0.discSide == side } }
    }

    mutating func take(_ image: StoredImage, preview: UIImage, source: Source? = nil) {
        pending = Shot(subject: step.subject, discSide: side, image: image, preview: preview, source: source)
    }

    /// Swaps the waiting photo for one cut where the user has chosen.
    mutating func adjust(_ image: StoredImage, preview: UIImage, crop: Source.Crop) {
        guard var source = pending?.source else { return }
        source.crop = crop
        source.isGuess = false
        take(image, preview: preview, source: source)
    }

    mutating func retake() {
        pending = nil
    }

    /// Keeps the photo that's waiting. Inside stays put, ready for another.
    mutating func keep() {
        guard let shot = pending else { return }
        pending = nil
        if let index = shots.firstIndex(where: { $0.id == replacing }) {
            shots[index] = shot
        } else {
            shots.append(shot)
        }
        if isRevisiting {
            showSummary()
        } else if step == .disc {
            if sideIndex + 1 < sides.count { sideIndex += 1 } else { showSummary() }
        } else if step != .inside {
            advance()
        }
    }

    /// Goes on without a photo. On the inside and the disc, this is how to finish.
    mutating func moveOn() {
        pending = nil
        if isRevisiting || step == .disc {
            showSummary()
        } else {
            advance()
        }
    }

    /// Takes one of the photos again, keeping its place.
    mutating func retake(_ shot: Shot) {
        add(Step(shot.subject), side: shot.discSide)
        replacing = shot.id
    }

    /// Goes back for one photo.
    mutating func add(_ step: Step, side: String? = nil) {
        self.step = step
        sideIndex = sides.firstIndex { $0 == side } ?? 0
        replacing = nil
        isRevisiting = true
        isSummary = false
    }

    mutating func remove(_ shot: Shot) {
        shots.removeAll { $0.id == shot.id }
    }

    private mutating func advance() {
        if let next = Step(rawValue: step.rawValue + 1) {
            step = next
        } else {
            showSummary()
        }
    }

    private mutating func showSummary() {
        isRevisiting = false
        replacing = nil
        isSummary = true
    }
}
