import CoreText
import SwiftUI

extension Font {
    /// Sofia Sans Condensed extra bold, for titles.
    static func title(size: CGFloat, relativeTo style: TextStyle = .largeTitle) -> Font {
        .custom("SofiaSansCondensed-ExtraBold", size: size, relativeTo: style)
    }

    /// Sofia Sans, for everything else.
    static func text(size: CGFloat, bold: Bool = false, relativeTo style: TextStyle = .body) -> Font {
        .custom(bold ? "SofiaSans-Bold" : "SofiaSans-Medium", size: size, relativeTo: style)
    }

    static func registerAppFonts() {
        let fonts = Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: nil) ?? []
        CTFontManagerRegisterFontURLs(fonts as CFArray, .process, true, nil)
    }
}

/// Follows the phone's light or dark setting.
extension Color {
    static let wallBackground = Color(light: 0xFFFFFF, dark: 0x17151B)
    static let wallControl = Color(light: 0xE7E4EC, dark: 0x33303A)
    /// Text on the two colours above. Also fills the chosen control, with `wallBackground` text.
    static let wallInk = Color(light: 0x17151B, dark: 0xFFFFFF)

    private init(light: Int, dark: Int) {
        self.init(uiColor: UIColor { traits in
            UIColor(MainColor(rawValue: traits.userInterfaceStyle == .dark ? dark : light).color)
        })
    }
}
