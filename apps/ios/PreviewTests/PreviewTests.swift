import XCTest
@testable import UnveiledPreview

/// The preview edition runs the whole app on the phone with no server.
@MainActor
final class PreviewTests: XCTestCase {
    func testEveryMainScreenWorks() async throws {
        let p = try await Page()
        try await p.see("Intentionally.")
        try await p.until("parseFloat(getComputedStyle(document.querySelector('.welcome-mark')).top)>20")
        XCTAssertEqual(p.app.preferredStatusBarStyle, .lightContent, "white status bar on the welcome photograph")
        try await p.tap(".w-secondary")
        try await p.type("#email", "you@example.test")
        try await p.type("#password", "a long enough password")
        try await p.tap("button[type=submit]")
        try await p.see("Your connection space") // opens on My connection, not Pulse
        XCTAssertEqual(p.app.preferredStatusBarStyle, .darkContent)
        var n = 10
        for (hash, text) in [("#/explore", "Explore your world"), ("#/rooms", "Discover yourself."), ("#/haven", "How are you feeling?"), ("#/journey", "Your journey"), ("#/you", "Terms, privacy and contact"),
                             ("#/legal/terms", "Draft."), ("#/legal/privacy", "What we collect"), ("#/safety", "Report a concern"), ("#/pulse", "What’s your energy today?")] {
            try await p.go(hash, text)
            let wide = await p.js("document.documentElement.scrollWidth>innerWidth")
            XCTAssertEqual(wide, "false", "\(hash) fits the phone")
            try await photo(p, "\(n)-" + hash.dropFirst(2).replacingOccurrences(of: "/", with: "-"))
            n += 1
        }
        // Downloading your data opens the iPhone's own save sheet.
        try await p.go("#/account", "Delete my account")
        _ = await p.js("[...document.querySelectorAll('button')].find(b=>b.textContent==='Download my data').click()")
        for _ in 0..<40 where p.app.presentedViewController == nil { try await Task.sleep(nanoseconds: 250_000_000) }
        XCTAssertTrue(p.app.presentedViewController is UIActivityViewController)
        p.app.dismiss(animated: false)
    }

    private func photo(_ p: Page, _ name: String) async throws {
        try await p.until("!document.querySelector('main[aria-busy]')")
        try await Task.sleep(nanoseconds: 3_000_000_000)
        let window = try XCTUnwrap(p.app.view.window)
        let image = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in window.drawHierarchy(in: window.bounds, afterScreenUpdates: true) }
        let shot = XCTAttachment(image: image)
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    func testOnlyOurOwnAddressOpensInside() {
        XCTAssertTrue(AppViewController.isOurs(URL(string: "unveiled://preview/app.html#/you")!))
        for other in ["https://example.com/", "unveiled://elsewhere/app.html", "file:///etc/hosts", "about:blank"] {
            XCTAssertFalse(AppViewController.isOurs(URL(string: other)!), other)
        }
    }
}
