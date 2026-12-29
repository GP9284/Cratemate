@preconcurrency import AVFoundation
import SwiftUI

enum CameraState: Equatable {
    case starting
    case ready
    /// The user has said no, or isn't allowed to say yes.
    case denied
    /// There's no camera, as in the simulator.
    case unavailable
}

/// What scanning needs from a camera, so tests can stand in for one.
protocol ScanCamera: Sendable {
    /// What to show a live picture of, if anything.
    var session: AVCaptureSession? { get }
    /// Asks for permission the first time.
    func start() async -> CameraState
    func stop()
    /// A photo as the camera saved it.
    func capture() async throws -> Data
}

struct CameraNotReady: Error {}

/// The main camera on the back of the phone.
final class BackCamera: NSObject, ScanCamera, AVCapturePhotoCaptureDelegate, @unchecked Sendable {
    private let captureSession = AVCaptureSession()
    private let output = AVCapturePhotoOutput()
    // The camera blocks while it starts, so it's only used from this queue, as is what's below.
    private let queue = DispatchQueue(label: "Camera", qos: .userInitiated)
    private var isConfigured = false
    private var waiting: CheckedContinuation<Data, any Error>?

    var session: AVCaptureSession? { captureSession }

    func start() async -> CameraState {
        // Looked for first, so nothing asks to use a camera that isn't there.
        guard Self.device != nil else { return .unavailable }
        guard await AVCaptureDevice.requestAccess(for: .video) else { return .denied }
        return await withCheckedContinuation { continuation in
            queue.async { continuation.resume(returning: self.run()) }
        }
    }

    func stop() {
        queue.async {
            if self.captureSession.isRunning { self.captureSession.stopRunning() }
        }
    }

    func capture() async throws -> Data {
        try await withCheckedThrowingContinuation { continuation in
            queue.async {
                // Asking for a photo without a working connection crashes.
                guard self.waiting == nil, let connection = self.output.connection(with: .video),
                      connection.isActive, connection.isEnabled
                else { return continuation.resume(throwing: CameraNotReady()) }
                // The app is only ever upright.
                if connection.isVideoRotationAngleSupported(90) { connection.videoRotationAngle = 90 }
                self.waiting = continuation
                self.output.capturePhoto(with: AVCapturePhotoSettings(), delegate: self)
            }
        }
    }

    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: (any Error)?) {
        let data = error == nil ? photo.fileDataRepresentation() : nil
        queue.async {
            let waiting = self.waiting
            self.waiting = nil
            if let data {
                waiting?.resume(returning: data)
            } else {
                waiting?.resume(throwing: error ?? CameraNotReady())
            }
        }
    }

    private static var device: AVCaptureDevice? {
        AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back)
    }

    private func run() -> CameraState {
        if !isConfigured {
            guard let device = Self.device, let input = try? AVCaptureDeviceInput(device: device) else { return .unavailable }
            captureSession.beginConfiguration()
            defer { captureSession.commitConfiguration() }
            captureSession.sessionPreset = .photo
            guard captureSession.canAddInput(input), captureSession.canAddOutput(output) else { return .unavailable }
            captureSession.addInput(input)
            captureSession.addOutput(output)
            isConfigured = true
        }
        // Configuration has to be committed before starting.
        queue.async {
            if !self.captureSession.isRunning { self.captureSession.startRunning() }
        }
        return .ready
    }
}

/// The live picture from the camera.
struct CameraPreview: UIViewRepresentable {
    let session: AVCaptureSession

    final class PreviewView: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var previewLayer: AVCaptureVideoPreviewLayer? { layer as? AVCaptureVideoPreviewLayer }
    }

    func makeUIView(context: Context) -> PreviewView {
        let view = PreviewView()
        view.previewLayer?.session = session
        view.previewLayer?.videoGravity = .resizeAspectFill
        return view
    }

    func updateUIView(_ view: PreviewView, context: Context) {}
}
