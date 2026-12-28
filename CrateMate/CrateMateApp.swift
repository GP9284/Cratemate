import SwiftData
import SwiftUI

@main
struct CrateMateApp: App {
    private let library: Result<ModelContainer, any Error>
    private let thumbnails: ThumbnailStore?

    init() {
        Font.registerAppFonts()
        library = Result { try LibraryStore.open() }
        thumbnails = (try? library.get()).map { ThumbnailStore(container: $0) }
    }

    var body: some Scene {
        WindowGroup {
            switch library {
            case .success(let container):
                LibraryView()
                    .modelContainer(container)
                    .environment(\.thumbnails, thumbnails)
            case .failure(let error):
                ContentUnavailableView(
                    "Your library couldn't be opened",
                    systemImage: "exclamationmark.triangle",
                    description: Text("Nothing has been deleted. Close CrateMate and open it again.\n\n\(error.localizedDescription)")
                )
            }
        }
    }
}
