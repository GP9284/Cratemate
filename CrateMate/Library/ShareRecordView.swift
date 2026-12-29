import SwiftData
import SwiftUI

/// Shows the card for a record and what can go on it, before opening the share sheet.
struct ShareRecordView: View {
    let record: Record

    @State private var options = ShareOptions()
    @State private var photoID: UUID?
    /// The chosen photo once it's been read. `image` is `nil` if there's none to show.
    @State private var loaded: (id: UUID?, image: UIImage?)?
    @State private var picture: (image: UIImage, file: SharedPicture)?
    @Environment(\.thumbnails) private var thumbnails
    @Environment(\.dismiss) private var dismiss

    init(record: Record) {
        self.record = record
        _photoID = State(initialValue: record.cover?.imageID ?? record.shareablePhotos.first?.imageID)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    preview
                        .frame(maxWidth: .infinity)
                        .frame(height: 300)
                        .listRowBackground(Color.clear)
                }
                choices
            }
            .navigationTitle("Share record")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
            .safeAreaInset(edge: .bottom) { shareButton }
        }
        .task(id: photoID) { await load() }
        // Redrawn when the photo or anything on the card changes.
        .task(id: Drawing(options: options, photoID: loaded?.id, isLoaded: loaded != nil)) { draw() }
    }

    private struct Drawing: Hashable {
        let options: ShareOptions
        let photoID: UUID?
        let isLoaded: Bool
    }

    @ViewBuilder private var preview: some View {
        if let picture {
            Image(uiImage: picture.image)
                .resizable()
                .scaledToFit()
                .clipShape(.rect(cornerRadius: 12))
                .accessibilityLabel("Card for \(record.title) by \(record.artist)")
        } else {
            ProgressView()
        }
    }

    @ViewBuilder private var choices: some View {
        let photos = record.shareablePhotos
        if photos.count > 1 {
            Section {
                Picker("Photo", selection: $photoID) {
                    ForEach(photos) { Text($0.name).tag($0.imageID) }
                }
            }
        }
        let hasNotes = !record.notes.trimmed.isEmpty
        if record.rating != nil || record.valuation != nil || hasNotes || record.discogsURL != nil {
            Section("Include") {
                if record.rating != nil { Toggle("My rating", isOn: $options.rating) }
                if record.valuation != nil { Toggle("What it's worth", isOn: $options.value) }
                if hasNotes { Toggle("My notes", isOn: $options.notes) }
                if record.discogsURL != nil { Toggle("Link to its Discogs page", isOn: $options.discogsLink) }
            }
        }
    }

    @ViewBuilder private var shareButton: some View {
        if let picture {
            ShareLink(
                item: picture.file,
                // Sent as words alongside the picture, by apps that take both.
                message: options.discogsLink ? record.discogsURL.map { Text($0.absoluteString) } : nil,
                preview: SharePreview("\(record.title) by \(record.artist)", image: Image(uiImage: picture.image))
            ) {
                Label("Share", systemImage: "square.and.arrow.up")
                    .font(.headline)
                    .frame(maxWidth: .infinity, minHeight: 36)
            }
            .buttonStyle(.borderedProminent)
            .padding(.horizontal, 20)
            .padding(.vertical, 10)
            // The options scroll under it, not through it.
            .background(.bar)
        }
    }

    private func load() async {
        let id = photoID
        // Nothing to share until the new photo is in, so the old one can't be sent by mistake.
        picture = nil
        loaded = nil
        var image: UIImage?
        if let id { image = await thumbnails?.largeImage(for: id) }
        guard !Task.isCancelled else { return }
        loaded = (id, image)
    }

    private func draw() {
        guard let loaded, loaded.id == photoID,
              let image = ShareCard(record: record, options: options, photo: loaded.image).picture(),
              let file = SharedPicture(image)
        else { return }
        picture = (image, file)
    }
}
