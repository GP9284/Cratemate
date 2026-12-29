import SwiftUI

/// Moves the corners of a crop by hand, on the photo as it was taken.
struct CornerEditor: View {
    let photo: UIImage
    let cancel: () -> Void
    let done: (Corners) -> Void

    @State private var corners: Corners
    /// Where the corner being dragged started.
    @State private var dragStart: CGPoint?

    init(photo: UIImage, corners: Corners, cancel: @escaping () -> Void, done: @escaping (Corners) -> Void) {
        self.photo = photo
        self.cancel = cancel
        self.done = done
        _corners = State(initialValue: corners)
    }

    private static let names = [
        String(localized: "Top left corner"), String(localized: "Top right corner"),
        String(localized: "Bottom right corner"), String(localized: "Bottom left corner"),
    ]

    var body: some View {
        VStack(spacing: 12) {
            GeometryReader { space in
                let frame = Self.frame(of: photo.size, in: space.size)
                let points = corners.points.map {
                    CGPoint(x: frame.minX + $0.x * frame.width, y: frame.minY + $0.y * frame.height)
                }
                ZStack(alignment: .topLeading) {
                    Image(uiImage: photo)
                        .resizable()
                        .frame(width: frame.width, height: frame.height)
                        .offset(x: frame.minX, y: frame.minY)
                        .accessibilityLabel("The photo being cropped")
                    // Dims what will be cut away.
                    Path { path in
                        path.addRect(frame)
                        path.addLines(points)
                        path.closeSubpath()
                    }
                    .fill(.black.opacity(0.6), style: FillStyle(eoFill: true))
                    Path { path in
                        path.addLines(points)
                        path.closeSubpath()
                    }
                    .stroke(corners.isUsable ? .white : .red, lineWidth: 2)
                    ForEach(points.indices, id: \.self) { index in
                        handle(index, frame: frame).position(points[index])
                    }
                }
                .coordinateSpace(.named("photo"))
            }
            Button("Whole photo") { corners = .whole }
                .font(.text(size: 17, bold: true))
                .frame(minHeight: 44)
            HStack(spacing: 12) {
                button("Cancel", isProminent: false, action: cancel)
                button("Crop", isProminent: true) { done(corners) }
                    .disabled(!corners.isUsable)
                    .opacity(corners.isUsable ? 1 : 0.4)
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 12)
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    /// Where the photo goes: as large as fits, with room around it to get hold of the corners.
    static func frame(of photo: CGSize, in space: CGSize) -> CGRect {
        let room = CGSize(width: max(space.width - 48, 1), height: max(space.height - 48, 1))
        let scale = min(room.width / max(photo.width, 1), room.height / max(photo.height, 1))
        let size = CGSize(width: photo.width * scale, height: photo.height * scale)
        return CGRect(
            x: (space.width - size.width) / 2, y: (space.height - size.height) / 2,
            width: size.width, height: size.height
        )
    }

    private func handle(_ index: Int, frame: CGRect) -> some View {
        Circle()
            .fill(.white.opacity(0.3))
            .overlay { Circle().strokeBorder(.white, lineWidth: 3) }
            .frame(width: 30, height: 30)
            .frame(width: 52, height: 52)
            .contentShape(.circle)
            .gesture(
                DragGesture(minimumDistance: 0, coordinateSpace: .named("photo"))
                    .onChanged { drag in
                        // Moved by as far as the finger has, so it can sit beside the corner.
                        let start = dragStart ?? corners.points[index]
                        dragStart = start
                        corners.move(index, to: CGPoint(
                            x: start.x + drag.translation.width / frame.width,
                            y: start.y + drag.translation.height / frame.height
                        ))
                    }
                    .onEnded { _ in dragStart = nil }
            )
            .accessibilityElement()
            .accessibilityLabel(Self.names[index])
            .accessibilityAction(named: "Move left") { nudge(index, x: -0.02, y: 0) }
            .accessibilityAction(named: "Move right") { nudge(index, x: 0.02, y: 0) }
            .accessibilityAction(named: "Move up") { nudge(index, x: 0, y: -0.02) }
            .accessibilityAction(named: "Move down") { nudge(index, x: 0, y: 0.02) }
    }

    private func nudge(_ index: Int, x: Double, y: Double) {
        let point = corners.points[index]
        corners.move(index, to: CGPoint(x: point.x + x, y: point.y + y))
    }

    private func button(_ title: LocalizedStringKey, isProminent: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.text(size: 18, bold: true))
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .frame(maxWidth: .infinity, minHeight: 52)
                .foregroundStyle(isProminent ? .black : .white)
                .background(isProminent ? Color.white : Color(white: 0.22), in: .capsule)
                .contentShape(.capsule)
        }
        .buttonStyle(.plain)
    }
}
