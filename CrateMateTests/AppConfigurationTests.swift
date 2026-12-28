import Foundation
import Testing
@testable import CrateMate

/// These run inside the app, so they also fail if the app can't launch.
struct AppConfigurationTests {
    @Test func appShowsItsNameOnTheHomeScreen() {
        #expect(Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String == "CrateMate")
    }

    @Test func minimumVersionMatchesTheReadme() {
        #expect(Bundle.main.object(forInfoDictionaryKey: "MinimumOSVersion") as? String == "18.0")
    }
}
