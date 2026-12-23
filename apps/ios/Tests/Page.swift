import WebKit
import XCTest
#if PREVIEW
@testable import UnveiledPreview
#else
@testable import Unveiled
#endif

/// Drives the app's page from a test that runs inside the app.
@MainActor
final class Page {
    let app: AppViewController

    /// A test can start a moment before the app has put its window on the screen.
    init() async throws {
        func find() -> AppViewController? {
            UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
                .compactMap { $0.rootViewController as? AppViewController }.first { $0.isViewLoaded }
        }
        for _ in 0..<120 where find() == nil { try await Task.sleep(nanoseconds: 250_000_000) }
        app = try XCTUnwrap(find())
    }

    func js(_ code: String) async -> String {
        await withCheckedContinuation { done in
            app.web.evaluateJavaScript("(()=>{try{return String(\(code))}catch(e){return 'ERR '+e.message}})()") { value, error in
                done.resume(returning: value as? String ?? "failed: \(String(describing: error))")
            }
        }
    }

    func until(_ code: String, line: UInt = #line) async throws {
        for _ in 0..<150 {
            if await js(code) == "true" { return }
            try await Task.sleep(nanoseconds: 300_000_000)
        }
        let page = await js("location.href+' '+document.body.innerText.slice(0,600)")
        XCTFail("Never true: \(code)\nPage: \(page)", line: line)
        throw URLError(.timedOut)
    }

    func see(_ text: String, line: UInt = #line) async throws {
        try await until("document.body.innerText.toLowerCase().includes(\(q(text.lowercased())))", line: line)
    }
    func tap(_ css: String, line: UInt = #line) async throws {
        try await until("!!document.querySelector(\(q(css)))", line: line)
        _ = await js("document.querySelector(\(q(css))).click()")
    }
    func type(_ css: String, _ value: String, line: UInt = #line) async throws {
        try await until("!!document.querySelector(\(q(css)))", line: line)
        _ = await js("document.querySelector(\(q(css))).value=\(q(value))")
    }
    func go(_ hash: String, _ text: String, line: UInt = #line) async throws {
        _ = await js("location.hash=\(q(hash))")
        try await see(text, line: line)
    }
    private func q(_ s: String) -> String { "'" + s.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "'", with: "\\'") + "'" }
}
