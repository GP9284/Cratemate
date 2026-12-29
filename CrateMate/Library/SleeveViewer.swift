import SwiftData
import SwiftUI

/// The photos full screen: swipe between them, and pinch or double-tap to zoom.
struct SleeveViewer: View {
    let record: Record

    @State private var selection: PersistentIdentifier
    @Environment(\.dismiss) private var dismiss

    init(record: Record, start: PersistentIdentifier) {
        self.record = record
        _selection = State(initialValue: start)
    }

    var body: some View {
        let pages = SleevePage.all(of: record)
        TabView(selection: $selection) {
            ForEach(pages) { page in
                ZoomablePhoto(imageID: page.imageID, name: page.title)
                    // A black disc would be lost against black.
                    .background(page.subject == .disc ? Color(white: 0.22) : .clear)
                    .tag(page.id)
            }
        }
        .tabViewStyle(.page(indexDisplayMode: .never))
        .ignoresSafeArea()
        .background(Color.black.ignoresSafeArea())
        .overlay(alignment: .top) {
            ZStack {
                Text(pages.first { $0.id == selection }?.title ?? "")
                    .font(.title(size: 24, relativeTo: .title2))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    .padding(.horizontal, 56)
                    .accessibilityAddTraits(.isHeader)
                HStack {
                    Button { dismiss() } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 18, weight: .bold))
                            .frame(width: 44, height: 44)
                            .background(.black.opacity(0.6), in: .circle)
                            .contentShape(.circle)
                    }
                    .accessibilityLabel("Close")
                    Spacer()
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        }
        .foregroundStyle(.white)
        .preferredColorScheme(.dark)
        .accessibilityAction(.escape) { dismiss() }
    }
}

/// A saved photo at full size, so small print stays sharp when zoomed.
private struct ZoomablePhoto: View {
    let imageID: UUID
    let name: String

    @Environment(\.thumbnails) private var thumbnails
    @State private var image: UIImage?

    var body: some View {
        Group {
            if let image {
                ZoomableImage(image: image, name: name)
            } else {
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .task(id: imageID) { image = await thumbnails?.fullImage(for: imageID) }
        // Only the photos near the one showing are held at full size.
        .onDisappear { image = nil }
        .onAppear {
            guard image == nil else { return }
            Task { image = await thumbnails?.fullImage(for: imageID) }
        }
    }
}

private struct ZoomableImage: UIViewRepresentable {
    let image: UIImage
    let name: String

    func makeUIView(context: Context) -> ZoomingScrollView {
        ZoomingScrollView()
    }

    func updateUIView(_ view: ZoomingScrollView, context: Context) {
        view.show(image)
        view.imageView.accessibilityLabel = name
    }
}

/// A picture that fits the screen until it's pinched or double-tapped. UIKit, as its
/// zooming stays under the fingers.
final class ZoomingScrollView: UIScrollView, UIScrollViewDelegate {
    let imageView = UIImageView()
    private var fittedSize = CGSize.zero

    init() {
        super.init(frame: .zero)
        delegate = self
        showsVerticalScrollIndicator = false
        showsHorizontalScrollIndicator = false
        contentInsetAdjustmentBehavior = .never
        imageView.isAccessibilityElement = true
        imageView.accessibilityTraits = .image
        addSubview(imageView)
        let tap = UITapGestureRecognizer(target: self, action: #selector(doubleTapped))
        tap.numberOfTapsRequired = 2
        addGestureRecognizer(tap)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("Not used") }

    func show(_ image: UIImage) {
        guard imageView.image !== image else { return }
        imageView.image = image
        fittedSize = .zero
        setNeedsLayout()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard let image = imageView.image, bounds.width > 0, bounds.height > 0 else { return }
        if bounds.size != fittedSize {
            fittedSize = bounds.size
            fit(image)
        }
        centre()
    }

    private func fit(_ image: UIImage) {
        minimumZoomScale = 1
        maximumZoomScale = 1
        zoomScale = 1
        let scale = min(bounds.width / image.size.width, bounds.height / image.size.height)
        imageView.frame = CGRect(x: 0, y: 0, width: image.size.width * scale, height: image.size.height * scale)
        contentSize = imageView.frame.size
        // Past one dot of the photo to one of the screen, to make tiny print bigger.
        let actualSize = image.size.width * image.scale / (imageView.frame.width * max(traitCollection.displayScale, 1))
        maximumZoomScale = max(4, actualSize * 2)
    }

    /// Keeps a picture that's smaller than the screen in the middle of it.
    private func centre() {
        let across = max((bounds.width - imageView.frame.width) / 2, 0)
        let down = max((bounds.height - imageView.frame.height) / 2, 0)
        contentInset = UIEdgeInsets(top: down, left: across, bottom: down, right: across)
    }

    func viewForZooming(in scrollView: UIScrollView) -> UIView? { imageView }

    func scrollViewDidZoom(_ scrollView: UIScrollView) { centre() }

    @objc private func doubleTapped(_ tap: UITapGestureRecognizer) {
        if zoomScale > minimumZoomScale {
            setZoomScale(minimumZoomScale, animated: true)
        } else {
            let point = tap.location(in: imageView)
            let size = CGSize(width: bounds.width / 3, height: bounds.height / 3)
            zoom(to: CGRect(x: point.x - size.width / 2, y: point.y - size.height / 2,
                            width: size.width, height: size.height), animated: true)
        }
    }
}
