import PhotosUI
import SwiftUI

/// Photographs a sleeve and its disc. Nothing is saved here: the photos are handed back.
struct ScanView: View {
    /// How much of the camera's width the guide covers. The photo is cut to it when the
    /// edges can't be found.
    static let guide = 0.86

    private let finished: ([ScanFlow.Shot]) -> Void

    @State private var camera: any ScanCamera
    @State private var flow: ScanFlow
    @State private var state = CameraState.starting
    @State private var isWorking = false
    @State private var picked: PhotosPickerItem?
    /// The uncut photo, while its corners are being moved.
    @State private var adjusting: UIImage?
    @State private var isConfirmingClose = false
    @State private var problem: String?
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL

    init(
        camera: any ScanCamera = BackCamera(), flow: ScanFlow = ScanFlow(),
        finished: @escaping ([ScanFlow.Shot]) -> Void
    ) {
        _camera = State(initialValue: camera)
        _flow = State(initialValue: flow)
        self.finished = finished
    }

    var body: some View {
        VStack(spacing: 0) {
            topBar
            if flow.isSummary {
                summary
            } else if let adjusting, let source = flow.pending?.source {
                editor(adjusting, source)
                    .disabled(isWorking)
            } else if let shot = flow.pending {
                review(shot)
            } else {
                capture
            }
        }
        .foregroundStyle(.white)
        .background(Color.black)
        .preferredColorScheme(.dark)
        .task {
            state = await camera.start()
            // Closed before the camera was ready.
            if Task.isCancelled { camera.stop() }
        }
        .onDisappear { camera.stop() }
        .task(id: picked) { await usePicked() }
        // Finishing with nothing taken just closes.
        .onChange(of: flow.isSummary && flow.shots.isEmpty) { _, isEmpty in
            if isEmpty { dismiss() }
        }
        .problemAlert($problem)
    }

    private var topBar: some View {
        ZStack {
            Text(flow.isSummary ? String(localized: "Your photos") : flow.title)
                .font(.title(size: 26, relativeTo: .title2))
                .accessibilityAddTraits(.isHeader)
            HStack {
                Button {
                    if flow.shots.isEmpty { dismiss() } else { isConfirmingClose = true }
                } label: {
                    Image(systemName: "xmark")
                        .font(.system(size: 18, weight: .bold))
                        .frame(width: 44, height: 44)
                        .contentShape(.circle)
                }
                .accessibilityLabel("Close")
                .confirmationDialog(
                    "Keep the photos you've taken?", isPresented: $isConfirmingClose, titleVisibility: .visible
                ) {
                    Button("Keep photos") { finish() }
                    Button("Discard photos", role: .destructive) { dismiss() }
                    Button("Carry on scanning", role: .cancel) {}
                }
                Spacer()
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    // MARK: Taking a photo

    private var capture: some View {
        VStack(spacing: 14) {
            Spacer(minLength: 0)
            viewfinder
            Text(hint)
                .font(.text(size: 16))
                .multilineTextAlignment(.center)
                .padding(.horizontal, 20)
            Spacer(minLength: 0)
            HStack {
                PhotosPicker(selection: $picked, matching: .images) {
                    Image(systemName: "photo.on.rectangle")
                        .font(.system(size: 24))
                        .frame(width: 80, height: 60)
                }
                .accessibilityLabel("Choose from library")
                Spacer()
                shutter
                Spacer()
                Button(flow.step == .inside || flow.step == .disc ? "Done" : "Skip") { flow.moveOn() }
                    .font(.text(size: 18, bold: true))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    .frame(width: 80, height: 60)
            }
            .disabled(isWorking)
            .padding(.horizontal, 20)
            .padding(.bottom, 12)
            .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        }
    }

    private var hint: String {
        switch flow.step {
        case .front, .back: String(localized: "Fit the sleeve inside the square, with a little floor or table around it.")
        case .inside: String(localized: "Open the gatefold, or show an insert or label. Take as many as you like.")
        case .disc: String(localized: "Lay the disc flat on a plain surface unlike its colour, and fit it in the circle.")
        }
    }

    /// The same shape as the camera's photos, so what's in the guide is what's kept.
    private var viewfinder: some View {
        Color(white: 0.12)
            .aspectRatio(3 / 4, contentMode: .fit)
            .overlay {
                switch state {
                case .starting:
                    ProgressView()
                case .ready:
                    if let session = camera.session { CameraPreview(session: session) }
                    if flow.step != .inside { guideShape }
                case .denied:
                    cameraMessage(
                        "CrateMate isn't allowed to use the camera. Turn it on in Settings, or choose a photo from your library.",
                        offersSettings: true
                    )
                case .unavailable:
                    cameraMessage("There's no camera to use. Choose a photo from your library.", offersSettings: false)
                }
            }
            .clipped()
    }

    /// A square for the sleeve, and a circle for the disc.
    private var guideShape: some View {
        GeometryReader { space in
            RoundedRectangle(cornerRadius: flow.step == .disc ? space.size.width : 4, style: .circular)
                .strokeBorder(.white, lineWidth: 3)
                .frame(width: space.size.width * Self.guide, height: space.size.width * Self.guide)
                .position(x: space.size.width / 2, y: space.size.height / 2)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func cameraMessage(_ text: LocalizedStringKey, offersSettings: Bool) -> some View {
        ScrollView {
            VStack(spacing: 16) {
                Text(text)
                    .font(.text(size: 18))
                    .multilineTextAlignment(.center)
                if offersSettings, let settings = URL(string: UIApplication.openSettingsURLString) {
                    Button("Open Settings") { openURL(settings) }
                        .buttonStyle(.borderedProminent)
                }
            }
            .padding(24)
            .frame(maxWidth: .infinity)
        }
    }

    private var shutter: some View {
        Button {
            Task { await takePhoto() }
        } label: {
            ZStack {
                Circle().strokeBorder(.white, lineWidth: 4)
                Circle().fill(.white).padding(8)
                if isWorking { ProgressView().tint(.black) }
            }
            .frame(width: 76, height: 76)
            .contentShape(.circle)
        }
        .disabled(state != .ready)
        .opacity(state == .ready ? 1 : 0.35)
        .accessibilityLabel("Take photo")
    }

    // MARK: Looking at photos

    @ViewBuilder private func editor(_ photo: UIImage, _ source: ScanFlow.Source) -> some View {
        let cancel = { adjusting = nil }
        let done = { (crop: ScanFlow.Source.Crop) in
            _ = Task { await adjust(source.original, to: crop) }
        }
        switch source.crop {
        case .corners(let corners):
            CornerEditor(photo: photo, corners: corners, cancel: cancel) { done(.corners($0)) }
        case .disc(let disc):
            CircleEditor(
                photo: photo, disc: disc,
                reset: .middle(Self.guide, aspect: photo.size.width / photo.size.height),
                cancel: cancel
            ) { done(.disc($0)) }
        }
    }

    private func review(_ shot: ScanFlow.Shot) -> some View {
        VStack(spacing: 14) {
            Image(uiImage: shot.preview)
                .resizable()
                .scaledToFit()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                // A black disc would be lost against black.
                .background(shot.subject == .disc ? Color(white: 0.22) : .clear)
                .accessibilityLabel("The photo you took")
            if let source = shot.source {
                if source.isGuess {
                    Text(shot.subject == .disc
                        ? "The disc's edge wasn't found. A plain surface unlike its colour helps, or adjust the circle."
                        : "The edges weren't found. Adjust the corners if it needs cropping.")
                        .font(.text(size: 16))
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 20)
                }
                Button(shot.subject == .disc ? "Adjust circle" : "Adjust corners", systemImage: "crop") {
                    Task { await startAdjusting(source.original) }
                }
                .font(.text(size: 17, bold: true))
                .frame(minHeight: 44)
                .disabled(isWorking)
                .dynamicTypeSize(...DynamicTypeSize.accessibility2)
            }
            HStack(spacing: 12) {
                ScanButton("Retake", isProminent: false) { flow.retake() }
                ScanButton("Use photo", isProminent: true) { flow.keep() }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 12)
        }
    }

    private var summary: some View {
        VStack(spacing: 12) {
            ScrollView {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12, alignment: .top), count: 2), spacing: 16) {
                    ForEach(flow.shots) { shot in
                        VStack(spacing: 2) {
                            Color(white: 0.12)
                                .aspectRatio(1, contentMode: .fit)
                                .overlay { Image(uiImage: shot.preview).resizable().scaledToFit() }
                                .accessibilityHidden(true)
                            Text(shot.name).font(.text(size: 16, bold: true))
                            HStack(spacing: 16) {
                                Button("Retake") { flow.retake(shot) }
                                    .accessibilityLabel("Retake \(shot.name)")
                                Button("Remove", role: .destructive) { flow.remove(shot) }
                                    .accessibilityLabel("Remove \(shot.name)")
                            }
                            .font(.text(size: 16))
                            .frame(minHeight: 44)
                        }
                    }
                }
                .padding(.horizontal, 20)
                ForEach(ScanFlow.Step.allCases, id: \.self) { step in
                    if step == .inside || step != .disc && !flow.shots.contains(where: { $0.subject == step.subject }) {
                        addButton("Add \(step.name.lowercased())") { flow.add(step) }
                    }
                }
                ForEach(flow.sidesNotTaken, id: \.self) { side in
                    addButton("Add side \(side)") { flow.add(.disc, side: side) }
                }
            }
            ScanButton("Save photos", isProminent: true, action: finish)
                .padding(.horizontal, 20)
                .padding(.bottom, 12)
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }

    private func addButton(_ title: LocalizedStringKey, action: @escaping () -> Void) -> some View {
        Button(title, systemImage: "plus", action: action)
            .font(.text(size: 17, bold: true))
            .frame(minHeight: 44)
    }

    // MARK: Actions

    private func takePhoto() async {
        guard !isWorking else { return }
        isWorking = true
        defer { isWorking = false }
        do {
            let data = try await camera.capture()
            try await take(data, guide: Self.guide)
        } catch {
            problem = String(localized: "The photo couldn't be taken. Try again.")
        }
    }

    private func usePicked() async {
        guard let picked else { return }
        isWorking = true
        defer {
            isWorking = false
            self.picked = nil
        }
        do {
            guard let data = try await picked.loadTransferable(type: Data.self) else { throw StoredImage.Failure.unreadable }
            try await take(data, guide: nil)
        } catch {
            problem = String(localized: "That photo couldn't be used. Try another one.")
        }
    }

    private func take(_ data: Data, guide: Double?) async throws {
        let image: StoredImage
        let source: ScanFlow.Source
        if flow.step == .disc {
            let cut = try await StoredImage.cutDisc(data, guide: guide)
            image = cut.image
            source = ScanFlow.Source(original: data, crop: .disc(cut.disc), isGuess: !cut.wasFound)
        } else {
            let cut = try await StoredImage.cutOut(data, isSquare: flow.step.isSquare, guide: guide)
            image = cut.image
            source = ScanFlow.Source(original: data, crop: .corners(cut.corners), isGuess: !cut.wasFound)
        }
        flow.take(image, preview: try await image.preview(maxPixels: 1200), source: source)
    }

    private func startAdjusting(_ original: Data) async {
        do {
            adjusting = try await StoredImage.preview(of: original, maxPixels: 1600)
        } catch {
            problem = String(localized: "The photo couldn't be opened. Try taking it again.")
        }
    }

    private func adjust(_ original: Data, to crop: ScanFlow.Source.Crop) async {
        guard !isWorking else { return }
        isWorking = true
        defer { isWorking = false }
        do {
            let image = switch crop {
            case .corners(let corners):
                try await StoredImage(cutting: original, to: corners, isSquare: flow.step.isSquare)
            case .disc(let disc):
                try await StoredImage(cuttingDisc: original, to: disc)
            }
            flow.adjust(image, preview: try await image.preview(maxPixels: 1200), crop: crop)
            adjusting = nil
        } catch {
            problem = String(localized: "The photo couldn't be cropped. Try again.")
        }
    }

    private func finish() {
        finished(flow.shots)
        dismiss()
    }
}
