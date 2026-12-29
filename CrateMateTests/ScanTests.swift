import ImageIO
import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
struct ScanTests {
    private let container: ModelContainer
    private var context: ModelContext { container.mainContext }

    init() throws {
        container = try ScreenLibrary.make()
    }

    private func image(_ color: UIColor = .red) async throws -> StoredImage {
        try await StoredImage(compressing: TestImage.jpeg(width: 100, height: 100, color: color))
    }

    private func subjects(_ flow: ScanFlow) -> [PhotoSubject] { flow.shots.map(\.subject) }

    @Test func goesFrontBackThenAsManyInsidesAsWanted() async throws {
        let image = try await image()
        var flow = ScanFlow()
        for step in [ScanFlow.Step.front, .back, .inside, .inside] {
            #expect(flow.step == step)
            flow.take(image, preview: UIImage())
            #expect(flow.pending != nil)
            flow.keep()
        }
        #expect(!flow.isSummary)
        flow.moveOn()
        #expect(flow.step == .disc && !flow.isSummary)
        flow.moveOn()
        #expect(flow.isSummary)
        #expect(subjects(flow) == [.front, .back, .inside, .inside])
    }

    @Test func theDiscIsPhotographedOneSideAtATime() async throws {
        let red = try await image(), blue = try await image(.blue)
        var flow = ScanFlow(sides: ["A", "B", "C", "D"], startingAt: .disc)
        for side in ["A", "B", "C", "D"] {
            #expect(flow.side == side && flow.title == "Side \(side)")
            flow.take(red, preview: UIImage())
            flow.keep()
        }
        #expect(flow.isSummary && flow.sidesNotTaken.isEmpty)
        #expect(flow.shots.map(\.discSide) == ["A", "B", "C", "D"])

        flow.retake(flow.shots[2])
        #expect(flow.side == "C")
        flow.take(blue, preview: UIImage())
        flow.keep()
        #expect(flow.isSummary)
        #expect(flow.shots.map(\.discSide) == ["A", "B", "C", "D"] && flow.shots[2].image == blue)

        flow.remove(flow.shots[1])
        #expect(flow.sidesNotTaken == ["B"])
        flow.add(.disc, side: "B")
        flow.take(red, preview: UIImage())
        flow.keep()
        #expect(flow.isSummary && flow.shots.last?.discSide == "B")
    }

    @Test func theDiscCanBeLeftOutOrStoppedPartWay() async throws {
        var flow = ScanFlow(startingAt: .disc)
        flow.take(try await image(), preview: UIImage())
        flow.keep()
        #expect(flow.side == "B")
        flow.moveOn()
        #expect(flow.isSummary)
        #expect(flow.shots.map(\.name) == ["Side A"] && flow.sidesNotTaken == ["B"])
    }

    @Test func anySideCanBeSkippedAndAPhotoTakenAgainBeforeUsingIt() async throws {
        let image = try await image()
        var flow = ScanFlow()
        flow.moveOn()
        flow.take(image, preview: UIImage())
        flow.retake()
        #expect(flow.pending == nil && flow.shots.isEmpty && flow.step == .back)
        flow.take(image, preview: UIImage())
        flow.keep()
        flow.moveOn()
        flow.moveOn()
        #expect(flow.isSummary)
        #expect(subjects(flow) == [.back])
    }

    @Test func photosCanBeTakenAgainAddedAndRemovedFromTheSummary() async throws {
        let red = try await image(), blue = try await image(.blue)
        var flow = ScanFlow()
        for _ in 0..<2 {
            flow.take(red, preview: UIImage())
            flow.keep()
        }
        flow.moveOn()
        flow.moveOn()

        flow.retake(flow.shots[0])
        #expect(!flow.isSummary && flow.step == .front)
        flow.take(blue, preview: UIImage())
        flow.keep()
        #expect(flow.isSummary)
        #expect(subjects(flow) == [.front, .back])
        #expect(flow.shots[0].image == blue)

        flow.add(.inside)
        flow.take(red, preview: UIImage())
        flow.keep()
        #expect(flow.isSummary)
        #expect(subjects(flow) == [.front, .back, .inside])

        // Changing your mind keeps what was there.
        flow.retake(flow.shots[1])
        flow.moveOn()
        #expect(flow.isSummary && flow.shots.count == 3)
        flow.remove(flow.shots[0])
        #expect(subjects(flow) == [.back, .inside])
    }

    @Test func aScannedFrontBecomesTheCoverOnlyIfThereIsNone() async throws {
        let red = try await image(), blue = try await image(.blue)
        var draft = RecordDraft()
        draft.title = "Dummy"
        draft.artist = "Portishead"
        draft.scans = [Scan(subject: .back, image: blue), Scan(subject: .front, image: red)]
        let record = try draft.save(to: nil, in: context)
        #expect(record.cover?.imageData == red.data)

        try context.saveOrUndo { record.add([Scan(subject: .front, image: blue), Scan(subject: .inside, image: blue), Scan(subject: .inside, image: blue)]) }
        #expect(record.cover?.imageData == red.data)
        #expect(record.shareablePhotos.map(\.subject) == [.front, .front, .back, .inside, .inside])
        #expect(Set((record.photos ?? []).map(\.order)).count == 5)
    }

    @Test func aChosenCoverStaysAheadOfAScannedFront() async throws {
        let red = try await image(), blue = try await image(.blue)
        var draft = RecordDraft()
        draft.title = "Dummy"
        draft.artist = "Portishead"
        draft.cover = .new(red)
        draft.scans = [Scan(subject: .front, image: blue)]
        let record = try draft.save(to: nil, in: context)
        #expect(record.cover?.imageData == red.data)
        #expect((record.photos ?? []).count == 2)
    }

    /// A plain picture has no edges to find.
    @Test func scansWithNoEdgesAreCutToTheGuide() async throws {
        let original = TestImage.rotatedPhotoWithLocation(width: 1600, height: 1200)
        let cut = try await StoredImage.cutOut(original, isSquare: true, guide: 0.9)
        #expect(!cut.wasFound)
        let picture = try #require(ImageCoding.decode(cut.image.data, maxPixels: StoredImage.maxPixels))
        #expect(picture.width == 1080 && picture.height == 1080)
        #expect(TestImage.properties(of: cut.image.data)[kCGImagePropertyGPSDictionary] == nil)

        // Big camera photos keep their detail.
        let large = try await StoredImage.cutOut(TestImage.jpeg(width: 4032, height: 3024), isSquare: true, guide: 0.86)
        let largePicture = try #require(ImageCoding.decode(large.image.data, maxPixels: StoredImage.maxPixels))
        #expect(largePicture.width > 2500 && largePicture.width <= StoredImage.maxPixels)
    }

    @Test func cornersMovedByHandReplaceTheGuess() async throws {
        let red = try await image(), blue = try await image(.blue)
        var flow = ScanFlow()
        let source = ScanFlow.Source(original: Data(), crop: .corners(.whole), isGuess: true)
        flow.take(red, preview: UIImage(), source: source)
        flow.adjust(blue, preview: UIImage(), crop: .corners(.square(0.5, aspect: 1)))
        let shot = try #require(flow.pending)
        #expect(shot.image == blue && shot.subject == .front)
        #expect(shot.source?.crop == .corners(.square(0.5, aspect: 1)))
        #expect(shot.source?.isGuess == false)
        #expect(flow.shots.isEmpty && flow.step == .front)
    }

    @Test func theSimulatorHasNoCamera() async {
        let camera = BackCamera()
        #expect(await camera.start() == .unavailable)
        await #expect(throws: CameraNotReady.self) { try await camera.capture() }
        camera.stop()
    }

    /// Without this the app crashes when it asks for the camera.
    @Test func saysWhyItWantsTheCamera() {
        let reason = Bundle.main.object(forInfoDictionaryKey: "NSCameraUsageDescription") as? String
        #expect(reason?.isEmpty == false)
    }
}
