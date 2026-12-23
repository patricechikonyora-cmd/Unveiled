import XCTest
@testable import UnveiledPreview

/// The preview edition runs the whole app on the phone with no server.
@MainActor
final class PreviewTests: XCTestCase {
    func testEveryMainScreenWorks() async throws {
        let p = try Page()
        try await p.see("Intentionally.")
        try await p.until("parseFloat(getComputedStyle(document.querySelector('.welcome-mark')).top)>20")
        XCTAssertEqual(p.app.preferredStatusBarStyle, .lightContent, "white status bar on the welcome photograph")
        try await p.tap(".w-secondary")
        try await p.type("#email", "you@example.test")
        try await p.type("#password", "a long enough password")
        try await p.tap("button[type=submit]")
        try await p.see("Your connection space") // opens on My connection, not Pulse
        XCTAssertEqual(p.app.preferredStatusBarStyle, .darkContent)
        for (hash, text) in [("#/explore", "explore"), ("#/rooms", "discover"), ("#/haven", "haven"), ("#/journey", "journey"), ("#/you", "Terms, privacy and contact"),
                             ("#/legal/terms", "Draft."), ("#/legal/privacy", "What we collect"), ("#/safety", "Report a concern"), ("#/pulse", "energy")] {
            try await p.go(hash, text)
            let wide = await p.js("document.documentElement.scrollWidth>innerWidth")
            XCTAssertEqual(wide, "false", "\(hash) fits the phone")
        }
        // Downloading your data opens the iPhone's own save sheet.
        try await p.go("#/account", "Delete my account")
        _ = await p.js("[...document.querySelectorAll('button')].find(b=>b.textContent==='Download my data').click()")
        for _ in 0..<40 where p.app.presentedViewController == nil { try await Task.sleep(nanoseconds: 250_000_000) }
        XCTAssertTrue(p.app.presentedViewController is UIActivityViewController)
        p.app.dismiss(animated: false)
    }

    func testOnlyOurOwnAddressOpensInside() {
        XCTAssertTrue(AppViewController.isOurs(URL(string: "unveiled://preview/app.html#/you")!))
        for other in ["https://example.com/", "unveiled://elsewhere/app.html", "file:///etc/hosts", "about:blank"] {
            XCTAssertFalse(AppViewController.isOurs(URL(string: other)!), other)
        }
    }
}
