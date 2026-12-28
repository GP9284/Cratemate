import SwiftUI

/// Shows a photo's thumbnail, or a placeholder until there is one.
struct ThumbnailView<Placeholder: View>: View {
    let imageID: UUID?
    var contentMode = ContentMode.fit
    @ViewBuilder let placeholder: Placeholder

    @Environment(\.thumbnails) private var thumbnails
    @State private var loaded: (id: UUID, image: UIImage)?

    private var image: UIImage? {
        guard let imageID else { return nil }
        if let loaded, loaded.id == imageID { return loaded.image }
        return thumbnails?.cachedThumbnail(for: imageID)
    }

    var body: some View {
        ZStack {
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .aspectRatio(contentMode: contentMode)
            } else {
                placeholder
            }
        }
        .task(id: imageID) {
            guard let imageID, let image = await thumbnails?.thumbnail(for: imageID) else { return }
            loaded = (imageID, image)
        }
    }
}
