import XCTest
@testable import Unveiled

/// Run on its own, once the server has been switched off.
@MainActor
final class OfflineTests: XCTestCase {
    func testSaysSoInsteadOfABlankScreen() async throws {
        let p = try await Page()
        for _ in 0..<80 where p.app.offline == nil { try await Task.sleep(nanoseconds: 250_000_000) }
        XCTAssertNotNil(p.app.offline)
    }
}
