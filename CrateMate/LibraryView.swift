import SwiftUI

/// Placeholder for the library, until the browsing screen is designed and built.
struct LibraryView: View {
    var body: some View {
        NavigationStack {
            ContentUnavailableView(
                "No records yet",
                systemImage: "opticaldisc",
                description: Text("Your vinyl collection will appear here.")
            )
            .navigationTitle("Library")
        }
    }
}

#Preview {
    LibraryView()
}
