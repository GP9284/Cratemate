import SwiftUI

/// A record's cover as a square, or a made-up one if it has none.
struct CoverView: View {
    let record: Record

    /// The cover's main colour, whether it's real or made up.
    static func color(of record: Record) -> MainColor {
        guard let cover = record.cover, cover.imageID != nil else {
            return MadeUpCover(title: record.title, artist: record.artist).background
        }
        return cover.mainColor ?? MainColor(rawValue: 0x808080)
    }

    var body: some View {
        Color.clear
            .aspectRatio(1, contentMode: .fit)
            .overlay {
                if let cover = record.cover, let imageID = cover.imageID {
                    ThumbnailView(imageID: imageID, contentMode: .fill) {
                        Self.color(of: record).color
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

    var background: MainColor { MainColor(rawValue: sleeve.background) }

    var body: some View {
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
