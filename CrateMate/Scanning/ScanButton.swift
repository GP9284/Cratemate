import SwiftUI

/// The big buttons along the bottom of the scanning screens.
struct ScanButton: View {
    private let title: LocalizedStringKey
    private let isProminent: Bool
    private let action: () -> Void

    init(_ title: LocalizedStringKey, isProminent: Bool, action: @escaping () -> Void) {
        self.title = title
        self.isProminent = isProminent
        self.action = action
    }

    var body: some View {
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
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }
}
