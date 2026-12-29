import SwiftData
import SwiftUI

/// The user's own rating. Tapping a star rates the record, and tapping it again takes the rating away.
struct RatingStars: View {
    let record: Record

    @State private var problem: String?
    @Environment(\.modelContext) private var context
    @ScaledMetric private var textSize = 26.0

    var body: some View {
        let rating = record.rating
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) {
                stars(rating)
                words(rating)
            }
            VStack(alignment: .leading, spacing: 0) {
                stars(rating)
                words(rating)
            }
        }
        .sensoryFeedback(.selection, trigger: rating)
        // One control for VoiceOver, swiped up or down to change.
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("My rating")
        .accessibilityValue(rating?.name ?? String(localized: "Not rated"))
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: set(Rating.adjusted(rating, by: 1))
            case .decrement: set(Rating.adjusted(rating, by: -1))
            @unknown default: break
            }
        }
        .problemAlert($problem)
    }

    private func stars(_ rating: Rating?) -> some View {
        // Kept small enough for five to fit across the phone.
        let size = min(textSize, 40)
        return HStack(spacing: 0) {
            ForEach(Rating.allCases, id: \.self) { star in
                Button { set(Rating.tapped(star, on: rating)) } label: {
                    Image(systemName: star.rawValue <= (rating?.rawValue ?? 0) ? "star.fill" : "star")
                        .font(.system(size: size))
                        .frame(width: max(44, size + 12), height: max(44, size + 12))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        // Lines the first star up with the title.
        .padding(.leading, -8)
    }

    @ViewBuilder private func words(_ rating: Rating?) -> some View {
        if rating == nil {
            // So that unrated never looks like a low score.
            Text("Not rated").font(.text(size: 16))
        } else {
            Button { set(nil) } label: {
                Text("Clear")
                    .font(.text(size: 16, bold: true))
                    .underline()
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
    }

    private func set(_ rating: Rating?) {
        guard rating != record.rating else { return }
        do {
            try record.rate(rating, in: context)
        } catch {
            problem = String(localized: "The rating couldn't be saved. \(error.localizedDescription)")
        }
    }
}

extension Rating {
    var name: String {
        self == .one ? String(localized: "1 star") : String(localized: "\(rawValue) stars")
    }

    /// Tapping the star a record already has takes the rating away.
    static func tapped(_ star: Rating, on current: Rating?) -> Rating? {
        star == current ? nil : star
    }

    /// One star more or fewer. Fewer than one is unrated.
    static func adjusted(_ current: Rating?, by step: Int) -> Rating? {
        Rating(rawValue: min((current?.rawValue ?? 0) + step, Rating.five.rawValue))
    }
}

extension Record {
    func rate(_ rating: Rating?, in context: ModelContext) throws {
        try context.saveOrUndo { self.rating = rating }
    }
}
