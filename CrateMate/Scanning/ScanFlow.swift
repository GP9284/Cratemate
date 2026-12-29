import UIKit

/// Where someone is in photographing a sleeve: front, back, then the inside, then a look at what was taken.
struct ScanFlow {
    enum Step: Int, CaseIterable {
        case front
        case back
        /// Gatefolds, inner sleeves, inserts and labels. There can be several.
        case inside

        var subject: PhotoSubject {
            switch self {
            case .front: .front
            case .back: .back
            case .inside: .inside
            }
        }

        var name: String {
            switch self {
            case .front: String(localized: "Front")
            case .back: String(localized: "Back")
            case .inside: String(localized: "Inside")
            }
        }

        /// The sleeve is square. What's inside can be any shape.
        var isSquare: Bool { self != .inside }

        init(_ subject: PhotoSubject) {
            self = Self.allCases.first { $0.subject == subject } ?? .inside
        }
    }

    /// The photo a shot was cut from, kept while scanning in case the corners need moving.
    struct Source {
        let original: Data
        var corners: Corners
        /// The sleeve's edges weren't found, and nobody has set the corners.
        var isGuess: Bool
    }

    struct Shot: Identifiable {
        let id = UUID()
        let subject: PhotoSubject
        let image: StoredImage
        /// A small copy to show on screen.
        let preview: UIImage
        var source: Source?
    }

    private(set) var step = Step.front
    private(set) var shots: [Shot] = []
    /// Taken, and waiting to be used or taken again.
    private(set) var pending: Shot?
    /// Looking over everything before it's saved.
    private(set) var isSummary = false

    /// Set when going back from the summary for one photo.
    private var isRevisiting = false
    private var replacing: Shot.ID?

    mutating func take(_ image: StoredImage, preview: UIImage, source: Source? = nil) {
        pending = Shot(subject: step.subject, image: image, preview: preview, source: source)
    }

    /// Swaps the waiting photo for one cut at corners chosen by hand.
    mutating func adjust(_ image: StoredImage, preview: UIImage, corners: Corners) {
        guard var source = pending?.source else { return }
        source.corners = corners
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
        } else if step != .inside {
            advance()
        }
    }

    /// Goes on without a photo. On the inside, this is how to finish.
    mutating func moveOn() {
        pending = nil
        if isRevisiting {
            showSummary()
        } else {
            advance()
        }
    }

    /// Takes one of the photos again, keeping its place.
    mutating func retake(_ shot: Shot) {
        add(Step(shot.subject))
        replacing = shot.id
    }

    mutating func add(_ step: Step) {
        self.step = step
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
