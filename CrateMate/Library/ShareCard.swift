import CoreTransferable
import SwiftData
import SwiftUI
import UniformTypeIdentifiers

/// What's been chosen to go with a shared record. Everything personal starts off, and isn't remembered,
/// so notes and value are never sent by accident.
struct ShareOptions: Hashable {
    var rating = false
    var value = false
    var notes = false
    var discogsLink = false
}

/// A record as a card to share. Only what's passed in goes on it.
struct ShareCard: View {
    let title: String
    let artist: String
    let year: Int?
    let rating: Rating?
    let value: Valuation?
    let notes: String?
    /// The chosen photo, already loaded. Without one the card gets a made-up cover.
    let photo: UIImage?
    let color: MainColor

    init(record: Record, options: ShareOptions, photo: UIImage?) {
        title = record.title
        artist = record.artist
        year = record.year
        rating = options.rating ? record.rating : nil
        value = options.value ? record.valuation : nil
        let notes = record.notes.trimmed
        self.notes = options.notes && !notes.isEmpty ? notes : nil
        self.photo = photo
        color = CoverView.color(of: record)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            cover
                .shadow(color: .black.opacity(0.35), radius: 14, y: 10)
                .frame(maxWidth: .infinity)
                .padding(.bottom, 6)
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.title(size: 40))
                Text(year.map { "\(artist), \(String($0))" } ?? artist).font(.text(size: 19, bold: true))
            }
            if let rating {
                HStack(spacing: 4) {
                    ForEach(Rating.allCases, id: \.self) { star in
                        Image(systemName: star.rawValue <= rating.rawValue ? "star.fill" : "star")
                    }
                }
                .font(.system(size: 22))
                .accessibilityElement()
                .accessibilityLabel("\(rating.rawValue) out of 5 stars")
            }
            if let value {
                Text("Worth about \(value.amount.formatted(.currency(code: value.currencyCode)))")
                    .font(.text(size: 19, bold: true))
            }
            if let notes {
                // Very long notes would make a picture too tall to read.
                Text(notes).font(.text(size: 17)).lineLimit(12)
            }
            Text("CrateMate").font(.text(size: 15, bold: true)).padding(.top, 6)
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(28)
        .frame(width: Self.width, alignment: .leading)
        .foregroundStyle(color.ink)
        .background(color.color)
    }

    @ViewBuilder private var cover: some View {
        let side = Self.width - 56
        if let photo {
            // All of it, whatever its shape.
            Image(uiImage: photo).resizable().scaledToFit().frame(maxWidth: side, maxHeight: side)
        } else {
            MadeUpCover(title: title, artist: artist).frame(width: side, height: side)
        }
    }

    /// The width of a shared picture in points. It's as tall as it needs to be, drawn at three times this.
    static let width: CGFloat = 390

    /// The card as a picture, the same for everyone whatever their text size.
    @MainActor func picture() -> UIImage? {
        let renderer = ImageRenderer(content: environment(\.dynamicTypeSize, .large))
        renderer.scale = 3
        renderer.isOpaque = true
        return renderer.uiImage
    }
}

/// The finished picture, as a JPEG made from scratch, so it carries nothing from the original photo.
struct SharedPicture: Transferable, Sendable {
    let data: Data

    init?(_ image: UIImage) {
        guard let data = image.jpegData(compressionQuality: 0.92) else { return nil }
        self.data = data
    }

    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .jpeg) { $0.data }
            .suggestedFileName("CrateMate.jpg")
    }
}

extension Record {
    var discogsURL: URL? {
        discogsReleaseID.flatMap { URL(string: "https://www.discogs.com/release/\($0)") }
    }

    /// Photos there's an image for: the front first, then the back, inside and discs.
    var shareablePhotos: [Photo] {
        // Disc photos go by side, whichever was taken first.
        func place(_ photo: Photo) -> (Int, String, Int) {
            (PhotoSubject.allCases.firstIndex(of: photo.subject) ?? 0, photo.discSide ?? "", photo.order)
        }
        return (photos ?? []).filter { !$0.isGone && $0.imageID != nil }.sorted { place($0) < place($1) }
    }
}

extension Photo {
    var name: String {
        switch subject {
        case .front: String(localized: "Front")
        case .back: String(localized: "Back")
        case .inside: String(localized: "Inside")
        case .disc: discSide.map { String(localized: "Disc, side \($0)") } ?? String(localized: "Disc")
        case .other: String(localized: "Other")
        }
    }
}
