import XCTest
@testable import Unveiled

/// The store edition against the real server software (demo data), as a member would use it.
@MainActor
final class StoreTests: XCTestCase {
    func testSignInStaysSignedInAndDeletes() async throws {
        let p = try await Page()
        try await p.see("Intentionally.")
        try await signIn(p)
        try await p.see("Your connection space")
        try await p.go("#/legal/child-safety", "How to report")
        // Starting the page again keeps the member signed in.
        _ = await p.js("location.hash='#/'")
        p.app.load()
        try await p.until("!!document.querySelector('nav.tabs a')")
        // Deleting really deletes: signing in afterwards is refused.
        try await p.go("#/account", "Delete my account")
        try await p.type("input[name=password]", "demo password 2026")
        try await p.tap("form button[type=submit]")
        try await p.see("Intentionally.")
        try await signIn(p)
        try await Task.sleep(nanoseconds: 3_000_000_000)
        let inside = await p.js("!!document.querySelector('nav.tabs a')")
        XCTAssertEqual(inside, "false")
    }

    private func signIn(_ p: Page) async throws {
        try await p.tap(".w-secondary")
        try await p.type("#email", "daniel@demo.test")
        try await p.type("#password", "demo password 2026")
        try await p.tap("button[type=submit]")
    }
}
