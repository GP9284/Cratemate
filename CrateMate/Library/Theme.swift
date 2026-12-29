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

/// The colours of one library view. They follow the phone's light or dark setting.
struct LibraryColors {
    let background: Color
    let control: Color
    /// Text on the two colours above.
    let ink: Color
    /// Fills the control that's switched on.
    let chosen: Color
    let chosenInk: Color

    static let wall = LibraryColors(
        background: Color(light: 0xFFFFFF, dark: 0x17151B),
        control: Color(light: 0xE7E4EC, dark: 0x33303A),
        ink: Color(light: 0x17151B, dark: 0xFFFFFF),
        chosen: Color(light: 0x17151B, dark: 0xFFFFFF),
        chosenInk: Color(light: 0xFFFFFF, dark: 0x17151B)
    )

    static let crate = LibraryColors(
        background: Color(light: 0xD3E6E6, dark: 0x10363E),
        control: Color(light: 0xB4D1D2, dark: 0x1D4A53),
        ink: Color(light: 0x10363E, dark: 0xFFFFFF),
        chosen: .wood,
        chosenInk: .woodInk
    )

    static let coverFlow = LibraryColors(
        background: Color(light: 0xFBEAF1, dark: 0x1F1024),
        control: Color(light: 0xF1D0DE, dark: 0x3B2340),
        ink: Color(light: 0x2A1230, dark: 0xFFFFFF),
        chosen: Color(light: 0xB4326B, dark: 0xF59BB6),
        chosenInk: Color(light: 0xFFFFFF, dark: 0x2A1230)
    )
}

extension Color {
    // The crate itself looks the same in light and dark.
    static let wood = Color(light: 0xDBA765, dark: 0xDBA765)
    static let woodEdge = Color(light: 0xF0C78E, dark: 0xF0C78E)
    static let woodGrain = Color(light: 0xC48F4C, dark: 0xC48F4C)
    static let woodInk = Color(light: 0x2A1708, dark: 0x2A1708)
    static let paper = Color(light: 0xFFFDF8, dark: 0xFFFDF8)

    fileprivate init(light: Int, dark: Int) {
        self.init(uiColor: UIColor { traits in
            UIColor(MainColor(rawValue: traits.userInterfaceStyle == .dark ? dark : light).color)
        })
    }
}
