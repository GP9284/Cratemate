# CrateMate

Vinyl organiser for iPhone and iPad.

CrateMate is moving to a web app, which is in [`web/`](web/README.md). The rest of this page is about the original iPhone app, built with Swift and SwiftUI.

The plan is in the [roadmap](https://github.com/GP9284/Cratemate/issues/17).

## Requirements

- A Mac with Xcode 26 or later
- iOS 18 or later on the iPhone or simulator

iOS 18 is the minimum because it has the improved SwiftData and the zoom transitions we want for opening a record from the crate.

## Run the app

1. Clone the repository and open `CrateMate.xcodeproj` in Xcode.
2. Choose an iPhone simulator at the top of the window.
3. Press **Cmd+R**.

To run on your own iPhone, first select the CrateMate target, open **Signing & Capabilities** and choose your team. If Xcode says the bundle identifier is taken, change it to one of your own.

## Run the tests

Press **Cmd+U** in Xcode. GitHub also builds the app and runs the tests on every pull request.

## Layout

- `CrateMate/`: the app
- `CrateMateTests/`: unit tests
- `CrateMate/Fonts/`: Sofia Sans, used under the [SIL Open Font License](CrateMate/Fonts/OFL.txt)

Xcode picks up files added to these folders automatically.
