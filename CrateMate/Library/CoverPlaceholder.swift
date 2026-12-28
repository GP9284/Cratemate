import SwiftUI

/// Stands in for a missing cover: a record on a plain sleeve.
struct CoverPlaceholder: View {
    var body: some View {
        Rectangle()
            .fill(.quaternary)
            .aspectRatio(1, contentMode: .fit)
            .overlay {
                Image(systemName: "opticaldisc")
                    .resizable()
                    .scaledToFit()
                    .foregroundStyle(.secondary)
                    .scaleEffect(0.5)
            }
    }
}
