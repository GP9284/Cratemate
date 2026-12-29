import SwiftUI

/// Moves and sizes the circle a disc is cut with, on the photo as it was taken.
struct CircleEditor: View {
    let photo: UIImage
    /// Where "Start again" puts the circle.
    let reset: DiscShape
    let cancel: () -> Void
    let done: (DiscShape) -> Void

    @State private var disc: DiscShape
    /// How the circle was when a drag began.
    @State private var dragStart: DiscShape?

    init(
        photo: UIImage, disc: DiscShape, reset: DiscShape,
        cancel: @escaping () -> Void, done: @escaping (DiscShape) -> Void
    ) {
        self.photo = photo
        self.reset = reset
        self.cancel = cancel
        self.done = done
        _disc = State(initialValue: disc)
    }

    var body: some View {
        VStack(spacing: 12) {
            GeometryReader { space in
                let frame = CornerEditor.frame(of: photo.size, in: space.size)
                let centre = CGPoint(
                    x: frame.minX + disc.centre.x * frame.width, y: frame.minY + disc.centre.y * frame.height
                )
                let radius = disc.radius * frame.width
                let place = CGAffineTransform(translationX: centre.x, y: centre.y).rotated(by: disc.angle)
                let oval = Path(ellipseIn: CGRect(
                    x: -radius, y: -radius * disc.squash, width: radius * 2, height: radius * 2 * disc.squash
                )).applying(place)
                ZStack(alignment: .topLeading) {
                    Image(uiImage: photo)
                        .resizable()
                        .frame(width: frame.width, height: frame.height)
                        .offset(x: frame.minX, y: frame.minY)
                        .accessibilityLabel("The photo being cropped")
                    // Dims what will be cut away.
                    Path { path in
                        path.addRect(frame)
                        path.addPath(oval)
                    }
                    .fill(.black.opacity(0.6), style: FillStyle(eoFill: true))
                    oval.stroke(.white, lineWidth: 2)
                    // Dragging anywhere moves the circle.
                    Color.clear
                        .contentShape(Rectangle())
                        .gesture(moving(in: frame))
                        .accessibilityElement()
                        .accessibilityLabel("The circle")
                        .accessibilityAction(named: "Move left") { nudge(x: -0.02, y: 0) }
                        .accessibilityAction(named: "Move right") { nudge(x: 0.02, y: 0) }
                        .accessibilityAction(named: "Move up") { nudge(x: 0, y: -0.02) }
                        .accessibilityAction(named: "Move down") { nudge(x: 0, y: 0.02) }
                        .accessibilityAction(named: "Make bigger") { disc.resize(to: disc.radius * 1.03) }
                        .accessibilityAction(named: "Make smaller") { disc.resize(to: disc.radius / 1.03) }
                    handle(centre: centre)
                        .position(handlePlace(centre: centre, radius: radius, within: space.size))
                }
                .coordinateSpace(.named("photo"))
            }
            Button("Start again") { disc = reset }
                .font(.text(size: 17, bold: true))
                .frame(minHeight: 44)
            HStack(spacing: 12) {
                ScanButton("Cancel", isProminent: false, action: cancel)
                ScanButton("Crop", isProminent: true) { done(disc) }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 12)
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    private func moving(in frame: CGRect) -> some Gesture {
        DragGesture(coordinateSpace: .named("photo"))
            .onChanged { drag in
                let start = dragStart ?? disc
                dragStart = start
                disc.move(to: CGPoint(
                    x: start.centre.x + drag.translation.width / frame.width,
                    y: start.centre.y + drag.translation.height / frame.height
                ))
            }
            .onEnded { _ in dragStart = nil }
    }

    /// The bottom right of the edge, held on screen however big the circle gets.
    private func handlePlace(centre: CGPoint, radius: Double, within size: CGSize) -> CGPoint {
        let turned = Double.pi / 4 - disc.angle
        let reach = radius * disc.squash / hypot(disc.squash * cos(turned), sin(turned))
        let step = reach * 0.707
        return CGPoint(
            x: min(max(centre.x + step, 15), size.width - 15), y: min(max(centre.y + step, 15), size.height - 15)
        )
    }

    /// Sits on the edge of the circle, and is pulled to size it.
    private func handle(centre: CGPoint) -> some View {
        Circle()
            .fill(.white)
            .frame(width: 30, height: 30)
            .overlay {
                Image(systemName: "arrow.up.left.and.arrow.down.right")
                    .font(.system(size: 13, weight: .bold))
                    .foregroundStyle(.black)
            }
            .frame(width: 52, height: 52)
            .contentShape(.circle)
            .gesture(
                DragGesture(minimumDistance: 0, coordinateSpace: .named("photo"))
                    .onChanged { drag in
                        let start = dragStart ?? disc
                        dragStart = start
                        // Grows by as much as the finger has moved out from the centre.
                        let before = hypot(drag.startLocation.x - centre.x, drag.startLocation.y - centre.y)
                        let now = hypot(drag.location.x - centre.x, drag.location.y - centre.y)
                        if before > 1 { disc.resize(to: start.radius * now / before) }
                    }
                    .onEnded { _ in dragStart = nil }
            )
            .accessibilityHidden(true)
    }

    private func nudge(x: Double, y: Double) {
        disc.move(to: CGPoint(x: disc.centre.x + x, y: disc.centre.y + y))
    }
}
