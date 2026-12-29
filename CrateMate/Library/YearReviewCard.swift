import SwiftData
import SwiftUI

/// One card of the year in review. The same view is shown on screen and shared as a picture,
/// so covers are passed in already loaded. Collection value never goes on a card.
struct YearReviewCard: View {
    let card: YearReview.Card
    let year: Int
    /// The year isn't over yet.
    let isSoFar: Bool
    let covers: [PersistentIdentifier: UIImage]

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            content
            Spacer(minLength: 12)
            Text(isSoFar ? "CrateMate, \(String(year)) so far" : "CrateMate, \(String(year))")
                .font(.text(size: 15, bold: true))
        }
        .padding(28)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(Self.color(of: card).ink)
    }

    /// Fills the screen behind the card, matching the cover where there is one.
    static func color(of card: YearReview.Card) -> MainColor {
        switch card {
        case .totals: MainColor(rawValue: 0x1F2A44)
        case .topRecord(let played): color(of: played)
        case .topSide(let side): color(of: side.record)
        case .topArtist: MainColor(rawValue: 0x5A2A6B)
        case .topGenre: MainColor(rawValue: 0x1D5C4D)
        case .oneSided: MainColor(rawValue: 0xD8432F)
        case .busiestMonth: MainColor(rawValue: 0xF2B632)
        case .streak: MainColor(rawValue: 0xEF7A29)
        case .added: MainColor(rawValue: 0x2F8F9D)
        case .unplayed: MainColor(rawValue: 0xEFE3D3)
        }
    }

    private static func color(of played: YearReview.Played) -> MainColor {
        played.record.map { CoverView.color(of: $0) }
            ?? MadeUpCover(title: played.title, artist: played.artist).background
    }

    @ViewBuilder private var content: some View {
        switch card {
        case .totals(let plays, let sides, let records, let top):
            heading(isSoFar ? "Your \(String(year)) so far" : "Your \(String(year)) in records")
            number(plays, plays == 1 ? "play" : "plays")
            number(sides, sides == 1 ? "side" : "sides")
            number(records, records == 1 ? "record" : "different records")
            grid(top.map { cover($0.record, $0.title, $0.artist) }, columns: 4)
        case .topRecord(let played):
            heading("Most played record")
            cover(played.record, played.title, played.artist)
            name(played.title, played.artist)
            line(Self.plays(played.count))
        case .topArtist(let artist):
            heading("Most played artist")
            big(artist.name)
            line(Self.plays(artist.count))
            grid(artist.records.prefix(4).map { cover($0.record, $0.title, $0.artist) }, columns: 2)
        case .topGenre(let genre):
            heading("Most played genre")
            big(genre.name)
            line(Self.plays(genre.count))
            grid(genre.records.prefix(4).map { cover($0.record, $0.title, $0.artist) }, columns: 2)
        case .topSide(let side):
            heading("Most played side")
            cover(side.record.record, side.record.title, side.record.artist)
            big("Side \(side.side)")
            name(side.record.title, side.record.artist)
            line(Self.plays(side.count))
        case .oneSided(let sides, let count):
            heading("Never flipped")
            line(count == 1 ? "One record only got one side played." : "\(count) records only got one side played.")
            ForEach(Array(sides.enumerated()), id: \.offset) { _, side in
                row(side.record, "Side \(side.side), \(Self.plays(side.count))")
            }
        case .busiestMonth(let month, let plays):
            heading("Busiest month")
            big(month.formatted(.dateTime.month(.wide)))
            line(Self.plays(plays))
        case .streak(let streak):
            heading("Longest run")
            number(streak.days, "days in a row")
            let day = Date.FormatStyle.dateTime.day().month(.wide)
            line("\(streak.first.formatted(day)) to \(streak.last.formatted(day))")
        case .added(let count, let top):
            heading("New this year")
            number(count, count == 1 ? "record added" : "records added")
            if top.isEmpty {
                line(count == 1 ? "It hasn't been played yet." : "None of them have been played yet.")
            } else {
                line("Played most")
                ForEach(Array(top.enumerated()), id: \.offset) { _, played in
                    row(played, Self.plays(played.count))
                }
            }
        case .unplayed(let count, let records):
            heading(isSoFar ? "Waiting for a spin" : "Missed out")
            number(count, count == 1 ? "record" : "records")
            line(isSoFar ? "Not played yet this year. Dig one out." : "Not played all year. Dig one out.")
            grid(records.map { cover($0, $0.title, $0.artist) }, columns: 3)
        }
    }

    private static func plays(_ count: Int) -> String {
        count == 1 ? String(localized: "1 play") : String(localized: "\(count) plays")
    }

    private func heading(_ text: LocalizedStringKey) -> some View {
        Text(text)
            .font(.title(size: 46))
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
    }

    private func big(_ text: String) -> some View {
        Text(text)
            .font(.title(size: 56))
            .fixedSize(horizontal: false, vertical: true)
    }

    private func number(_ value: Int, _ unit: LocalizedStringKey) -> some View {
        VStack(alignment: .leading, spacing: -4) {
            Text(value, format: .number).font(.title(size: 80))
            Text(unit).font(.text(size: 22, bold: true))
        }
        .accessibilityElement(children: .combine)
    }

    private func line(_ text: String) -> some View {
        Text(text)
            .font(.text(size: 22, bold: true))
            .fixedSize(horizontal: false, vertical: true)
    }

    private func name(_ title: String, _ artist: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(.title(size: 34, relativeTo: .title))
            Text(artist).font(.text(size: 20))
        }
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .combine)
    }

    private func row(_ played: YearReview.Played, _ detail: String) -> some View {
        HStack(spacing: 14) {
            cover(played.record, played.title, played.artist)
                .frame(width: 68, height: 68)
            VStack(alignment: .leading, spacing: 2) {
                Text(played.title).font(.text(size: 19, bold: true)).lineLimit(2)
                Text(detail).font(.text(size: 16))
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func grid(_ covers: [some View], columns: Int) -> some View {
        SquareGrid(columns: columns, views: covers)
    }

    /// Always hidden from VoiceOver where the words beside it name the record.
    private func cover(_ record: Record?, _ title: String, _ artist: String) -> some View {
        Color.clear
            .aspectRatio(1, contentMode: .fit)
            .overlay {
                if let record, let image = covers[record.persistentModelID] {
                    Image(uiImage: image).resizable().scaledToFill()
                } else if let record, record.cover?.imageID != nil {
                    CoverView.color(of: record).color
                } else {
                    MadeUpCover(title: title, artist: artist)
                }
            }
            .clipped()
            .accessibilityElement()
            .accessibilityLabel("\(title) by \(artist)")
    }
}

/// Rows of equal squares. A lazy grid draws nothing when a card is turned into a picture.
private struct SquareGrid<Content: View>: View {
    let columns: Int
    let views: [Content]

    var body: some View {
        Grid(horizontalSpacing: 8, verticalSpacing: 8) {
            ForEach(0..<(views.count + columns - 1) / columns, id: \.self) { row in
                GridRow {
                    ForEach(0..<columns, id: \.self) { column in
                        let index = row * columns + column
                        if index < views.count {
                            views[index]
                        } else {
                            Color.clear.aspectRatio(1, contentMode: .fit)
                        }
                    }
                }
            }
        }
    }
}

extension YearReviewCard {
    /// The size of a shared picture in points. It's drawn at three times this.
    static let pictureSize = CGSize(width: 390, height: 693)

    /// The card as a picture, the same for everyone whatever their text size.
    @MainActor func picture() -> UIImage? {
        let renderer = ImageRenderer(
            content: frame(width: Self.pictureSize.width, height: Self.pictureSize.height, alignment: .top)
                .background(Self.color(of: card).color)
                .environment(\.dynamicTypeSize, .large)
        )
        renderer.scale = 3
        renderer.isOpaque = true
        return renderer.uiImage
    }
}
