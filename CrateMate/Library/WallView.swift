import SwiftUI

/// Every cover, edge to edge.
struct WallView: View {
    let records: [Record]
    let sort: WallSort
    /// How many covers fit across the screen.
    let columns: Int
    let open: (Record) -> Void

    var body: some View {
        let sorted = sort.sort(records)
        // With three across, the newest record is shown large, with the next two beside it.
        let hasLargeCover = sort == .newest && columns == 3 && sorted.count >= 3
        ScrollView {
            VStack(spacing: 0) {
                if hasLargeCover {
                    LargeCoverLayout {
                        ForEach(sorted.prefix(3), content: tile)
                    }
                }
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: columns), spacing: 0) {
                    ForEach(hasLargeCover ? sorted.dropFirst(3) : sorted[...], content: tile)
                }
            }
        }
    }

    private func tile(_ record: Record) -> some View {
        Button { open(record) } label: { WallTile(record: record) }
            .buttonStyle(.plain)
            .accessibilityLabel("\(record.title), \(record.artist)")
            .accessibilityHint("Opens the record")
    }
}

/// One square two thirds of the width, with two small ones stacked beside it.
private struct LargeCoverLayout: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.replacingUnspecifiedDimensions().width
        return CGSize(width: width, height: width * 2 / 3)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let side = bounds.width / 3
        for (index, subview) in subviews.enumerated() {
            let size = index == 0 ? side * 2 : side
            let point = index == 0
                ? bounds.origin
                : CGPoint(x: bounds.minX + side * 2, y: bounds.minY + side * CGFloat(index - 1))
            subview.place(at: point, proposal: ProposedViewSize(width: size, height: size))
        }
    }
}

private struct WallTile: View {
    let record: Record

    var body: some View {
        Color.clear
            .aspectRatio(1, contentMode: .fit)
            .overlay {
                if let cover = record.cover, let imageID = cover.imageID {
                    ThumbnailView(imageID: imageID, contentMode: .fill) {
                        cover.mainColor?.color ?? .wallControl
                    }
                } else {
                    MadeUpCover(title: record.title, artist: record.artist)
                }
            }
            .clipped()
            .contentShape(Rectangle())
    }
}

/// Stands in for a missing cover, with the title and artist on one of ten sleeves.
struct MadeUpCover: View {
    let title: String
    let artist: String

    @ScaledMetric private var textScale = 1.0

    private static let sleeves: [(background: Int, disc: Int)] = [
        (0x0F3D5C, 0xF26B38), (0xD8432F, 0xF6D9C0), (0xF2B632, 0x1F2A44), (0x1D5C4D, 0xF3A6A0),
        (0x5A2A6B, 0xF59BB6), (0xEFE3D3, 0xC8352B), (0x26232B, 0xE8E1D3), (0xE97FA0, 0x7A1F3D),
        (0x2F8F9D, 0xFFF1D0), (0xEF7A29, 0xFFF0D6),
    ]

    /// The same record always gets the same sleeve.
    private var sleeve: (background: Int, disc: Int) {
        let sum = (title + artist).unicodeScalars.reduce(0) { ($0 &* 31 &+ Int($1.value)) % 1_000_003 }
        return Self.sleeves[sum % Self.sleeves.count]
    }

    var body: some View {
        let background = MainColor(rawValue: sleeve.background)
        GeometryReader { geometry in
            let side = geometry.size.width
            ZStack(alignment: .topLeading) {
                background.color
                // Large text needs the whole sleeve.
                if textScale < 1.15 {
                    Circle()
                        .fill(MainColor(rawValue: sleeve.disc).color)
                        .overlay { Circle().fill(background.color).frame(width: side * 0.09) }
                        .frame(width: side * 0.7, height: side * 0.7)
                        .position(x: side * 0.72, y: side * 0.94)
                }
                VStack(alignment: .leading, spacing: 0) {
                    Text(title)
                        .font(.custom("SofiaSansCondensed-ExtraBold", fixedSize: max(side * 0.12, 15) * textScale))
                        .lineLimit(2)
                    Text(artist)
                        .font(.custom("SofiaSans-Bold", fixedSize: max(side * 0.065, 11) * textScale))
                        .lineLimit(1)
                }
                .minimumScaleFactor(0.7)
                .foregroundStyle(background.ink)
                .padding(side * 0.06)
            }
        }
        .clipped()
    }
}
