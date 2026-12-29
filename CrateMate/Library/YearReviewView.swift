import SwiftData
import SwiftUI

/// The year in review, as full-screen cards to swipe through.
struct YearReviewView: View {
    private let today: Date
    /// `nil` until the plays have been looked at, then the newest year with any.
    @State private var year: Int?
    @State private var years: [Int] = []
    @State private var review: YearReview?
    @State private var page = 0
    @State private var covers: [PersistentIdentifier: UIImage] = [:]
    @State private var picture: UIImage?
    @State private var loads = 0
    @State private var problem: String?
    @Environment(\.modelContext) private var context
    @Environment(\.thumbnails) private var thumbnails
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dismiss) private var dismiss

    init(today: Date = .now, page: Int = 0) {
        self.today = today
        _page = State(initialValue: page)
    }

    private var cards: [YearReview.Card] { review?.cards ?? [] }
    private var isSoFar: Bool { year == Calendar.yearReview.component(.year, from: today) }

    private var color: MainColor {
        cards.indices.contains(page) ? YearReviewCard.color(of: cards[page]) : MainColor(rawValue: 0x1F2A44)
    }

    var body: some View {
        VStack(spacing: 0) {
            topBar
            if cards.isEmpty {
                Spacer()
                if review != nil {
                    ContentUnavailableView(
                        "No plays yet", systemImage: "opticaldisc",
                        description: Text("Tap “Played it” on a record, and your year builds up here.")
                    )
                }
                Spacer()
            } else {
                pages
                bottomBar
            }
        }
        .foregroundStyle(color.ink)
        .background(color.color.ignoresSafeArea())
        // Makes the status bar readable on the card's colour, as on the record screen.
        .preferredColorScheme(color.ink == .white ? .dark : .light)
        .task(id: year) {
            load()
            await loadCovers()
        }
        // The picture to share is redrawn when the card, or what's on it, changes.
        .task(id: [page, loads, covers.count]) { draw() }
        .problemAlert($problem)
    }

    private var topBar: some View {
        HStack {
            Button { dismiss() } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 18, weight: .bold))
                    .frame(width: 44, height: 44)
                    .overlay { Circle().strokeBorder(color.ink, lineWidth: 2) }
                    .contentShape(.circle)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Close")
            Spacer()
            if years.count > 1 {
                Menu {
                    Picker("Year", selection: Binding { year ?? 0 } set: { year = $0; page = 0 }) {
                        ForEach(years, id: \.self) { Text(String($0)).tag($0) }
                    }
                } label: {
                    Label(String(year ?? 0), systemImage: "chevron.down")
                        .font(.text(size: 17, bold: true))
                        .padding(.horizontal, 18)
                        .frame(minHeight: 44)
                        .overlay { Capsule().strokeBorder(color.ink, lineWidth: 2) }
                        .contentShape(.capsule)
                }
                .foregroundStyle(color.ink)
                .accessibilityLabel("Year, \(String(year ?? 0))")
            }
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 10)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    private var pages: some View {
        TabView(selection: $page) {
            ForEach(cards.indices, id: \.self) { index in
                GeometryReader { space in
                    ScrollView {
                        card(at: index).frame(minHeight: space.size.height, alignment: .top)
                    }
                    .scrollBounceBehavior(.basedOnSize)
                }
                .tag(index)
            }
        }
        .tabViewStyle(.page(indexDisplayMode: .never))
    }

    private func card(at index: Int) -> YearReviewCard {
        YearReviewCard(card: cards[index], year: year ?? 0, isSoFar: isSoFar, covers: covers)
    }

    private var bottomBar: some View {
        HStack(spacing: 8) {
            step(-1, "Previous card", systemImage: "chevron.left")
            Text("\(page + 1) of \(cards.count)")
                .font(.text(size: 16, bold: true))
                .monospacedDigit()
            step(1, "Next card", systemImage: "chevron.right")
            Spacer()
            if let picture {
                let image = Image(uiImage: picture)
                ShareLink(item: image, preview: SharePreview("My \(String(year ?? 0)) in records", image: image)) {
                    // Just the icon when the words don't fit, as with large text.
                    ViewThatFits(in: .horizontal) {
                        Label("Share", systemImage: "square.and.arrow.up")
                            .lineLimit(1)
                            .fixedSize()
                        Image(systemName: "square.and.arrow.up")
                    }
                    .font(.text(size: 17, bold: true))
                    .padding(.horizontal, 14)
                    .frame(minWidth: 44, minHeight: 44)
                    .overlay { Capsule().strokeBorder(color.ink, lineWidth: 2) }
                    .contentShape(.capsule)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Share this card")
            }
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 10)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    private func step(_ by: Int, _ label: LocalizedStringKey, systemImage: String) -> some View {
        let allowed = cards.indices.contains(page + by)
        return Button {
            withAnimation(reduceMotion ? nil : .default) { page += by }
        } label: {
            Image(systemName: systemImage)
                .font(.system(size: 18, weight: .bold))
                .frame(width: 44, height: 44)
                .contentShape(.circle)
        }
        .buttonStyle(.plain)
        .disabled(!allowed)
        .opacity(allowed ? 1 : 0.35)
        .accessibilityLabel(label)
    }

    private func load() {
        do {
            let plays = try context.fetch(FetchDescriptor<Play>())
            var records = FetchDescriptor<Record>()
            records.relationshipKeyPathsForPrefetching = [\.photos]
            years = YearReview.years(of: plays)
            if year == nil, let newest = years.first {
                // Starts the loading again, with the year filled in.
                year = newest
                return
            }
            review = YearReview(year: year ?? 0, plays: plays, records: try context.fetch(records))
            loads += 1
        } catch {
            problem = String(localized: "The plays couldn't be read. \(error.localizedDescription)")
        }
    }

    private func loadCovers() async {
        guard let thumbnails else { return }
        for record in cards.flatMap(\.records) where covers[record.persistentModelID] == nil {
            guard let imageID = record.cover?.imageID else { continue }
            covers[record.persistentModelID] = await thumbnails.thumbnail(for: imageID)
        }
    }

    private func draw() {
        picture = cards.indices.contains(page) ? card(at: page).picture() : nil
    }
}

extension YearReview.Card {
    /// The records whose covers are on the card.
    var records: [Record] {
        switch self {
        case .totals(_, _, _, let top), .added(_, let top): top.compactMap(\.record)
        case .topRecord(let played): [played.record].compactMap { $0 }
        case .topArtist(let named), .topGenre(let named): named.records.prefix(4).compactMap(\.record)
        case .topSide(let side): [side.record.record].compactMap { $0 }
        case .oneSided(let sides, _): sides.compactMap(\.record.record)
        case .busiestMonth, .streak: []
        case .unplayed(_, let records): records
        }
    }
}

/// A December reminder that the year in review is there. Dismissing it lasts until next year.
struct YearReviewOffer: View {
    private let year: Int
    private let open: () -> Void
    @Query private var plays: [Play]
    @AppStorage("yearReviewDismissed") private var dismissed = 0

    init(year: Int, open: @escaping () -> Void) {
        self.year = year
        self.open = open
        let start = Calendar.yearReview.dates(ofYear: year)?.lowerBound ?? .distantFuture
        var descriptor = FetchDescriptor<Play>(predicate: #Predicate { $0.date >= start })
        descriptor.fetchLimit = 1
        _plays = Query(descriptor)
    }

    var body: some View {
        if !plays.isEmpty, dismissed != year {
            HStack(spacing: 4) {
                Button(action: open) {
                    HStack {
                        Text("Your \(String(year)) in records is ready")
                            .font(.text(size: 16, bold: true))
                            .multilineTextAlignment(.leading)
                        Spacer(minLength: 8)
                        Image(systemName: "chevron.right").font(.system(size: 14, weight: .bold))
                    }
                    .padding(.leading, 16)
                    .padding(.vertical, 10)
                    .frame(minHeight: 48)
                    .contentShape(Rectangle())
                }
                Button { dismissed = year } label: {
                    Image(systemName: "xmark")
                        .font(.system(size: 14, weight: .bold))
                        .frame(width: 44, height: 48)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("Dismiss")
            }
            .buttonStyle(.plain)
            .foregroundStyle(MainColor(rawValue: 0x1F2A44).ink)
            .background(MainColor(rawValue: 0x1F2A44).color, in: .rect(cornerRadius: 14))
            .padding(.horizontal, 20)
            .padding(.bottom, 8)
            .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        }
    }
}
