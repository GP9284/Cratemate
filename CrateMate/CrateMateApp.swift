import SwiftData
import SwiftUI

@main
struct CrateMateApp: App {
    private let library = Result { try LibraryStore.open() }

    var body: some Scene {
        WindowGroup {
            switch library {
            case .success(let container):
                LibraryView()
                    .modelContainer(container)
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
