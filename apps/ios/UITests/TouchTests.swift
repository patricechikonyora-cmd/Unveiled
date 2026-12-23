import XCTest

/// Real touches, as a finger would make them, with pictures of what the phone shows.
final class TouchTests: XCTestCase {
    @MainActor
    func testTouchingThroughTheApp() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launch()
        let page = app.webViews.firstMatch
        XCTAssertTrue(page.links["I already have an account"].waitForExistence(timeout: 90))
        photo("01-welcome")
        let email = page.textFields.firstMatch
        touch(page.links["I already have an account"], until: email)
        if !email.exists {
            photo("90-stuck")
            print("STUCK \(app.debugDescription)")
            XCTFail("The sign-in form did not open after a touch")
        }
        email.tap(); email.typeText("you@example.test")
        page.secureTextFields.firstMatch.tap(); page.secureTextFields.firstMatch.typeText("a long enough password\n")
        XCTAssertTrue(page.links["Explore"].waitForExistence(timeout: 180))
        photo("02-home")
        for (i, (tab, heading)) in [("Explore", "Explore your world"), ("Journey", "Your journey"), ("You", "Your private profile")].enumerated() {
            let text = page.staticTexts[heading]
            touch(page.links[tab].firstMatch, until: text)
            XCTAssertTrue(text.exists, "\(tab) opens")
            photo("0\(i + 3)-\(tab.lowercased())")
        }
        let terms = page.links.containing(NSPredicate(format: "label CONTAINS 'Terms, privacy'")).firstMatch
        XCTAssertTrue(terms.waitForExistence(timeout: 90))
        for _ in 0..<6 where !terms.isHittable { page.swipeUp() }
        touch(terms, until: page.staticTexts["Terms, privacy and contact."])
        XCTAssertTrue(page.staticTexts["Terms, privacy and contact."].exists)
        photo("06-documents")
        // Swiping from the left edge goes back, as in other iPhone apps.
        let edge = app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5))
        edge.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)))
        XCTAssertTrue(page.staticTexts["Terms, privacy and contact."].waitForNonExistence(timeout: 90))
    }

    /// The test machine can be slow enough for a tap to be read as a long press, so a tap that did nothing is tried again.
    @MainActor
    private func touch(_ target: XCUIElement, until result: XCUIElement) {
        for attempt in 1...6 {
            target.tap()
            if result.waitForExistence(timeout: 25) { return }
            print("Tap \(attempt) had no effect")
        }
    }

    @MainActor
    private func photo(_ name: String) {
        Thread.sleep(forTimeInterval: 2.5)
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
