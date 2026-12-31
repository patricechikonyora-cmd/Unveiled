import UIKit
import WebKit

/// Shows the Unveiled app full screen. Only Unveiled's own address is ever opened here; every other link opens in Safari.
/// The preview edition answers that address from files inside the app, so it needs no server.
final class AppViewController: UIViewController {
    #if PREVIEW
    static let start = URL(string: "unveiled://preview/app.html")!
    #else
    static let start: URL = {
        let server = (Bundle.main.object(forInfoDictionaryKey: "ServerURL") as? String) ?? ""
        return URL(string: server.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/app/") ?? URL(string: "about:blank")!
    }()
    #endif

    private(set) var web: WKWebView!
    private(set) var offline: UIView?
    private var barStyle: UIStatusBarStyle = .lightContent
    override var preferredStatusBarStyle: UIStatusBarStyle { barStyle }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "Plum")

        let config = WKWebViewConfiguration()
        // The app recognises itself by this (see inStoreApp in app.js).
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1"
        config.applicationNameForUserAgent = "UnveiledApp/\(version)"
        #if PREVIEW
        config.setURLSchemeHandler(BundledFiles(), forURLScheme: "unveiled")
        #endif
        // What the web page may ask the phone to do: match the bar colours, and save the member's own data.
        // Safe because no other site is ever loaded in this view.
        config.userContentController.add(Bridge(self), name: "unveiled")
        config.userContentController.addUserScript(WKUserScript(source: """
        window.UnveiledApp = { saveFile: (name, text) => webkit.messageHandlers.unveiled.postMessage({ save: name, text }) };
        document.addEventListener('DOMContentLoaded', () => {
          const m = document.querySelector('meta[name="theme-color"]'); if (!m) return;
          const tell = () => webkit.messageHandlers.unveiled.postMessage({ theme: m.content });
          new MutationObserver(tell).observe(m, { attributes: true, attributeFilter: ['content'] }); tell();
        });
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true))

        web = WKWebView(frame: view.bounds, configuration: config)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.allowsLinkPreview = false
        web.isOpaque = false
        web.backgroundColor = UIColor(named: "Plum")
        web.scrollView.contentInsetAdjustmentBehavior = .never // the page leaves room for the notch itself
        view.addSubview(web)
        load()
    }

    func load() { web.load(URLRequest(url: Self.start)) }

    static func isOurs(_ url: URL) -> Bool {
        url.scheme == start.scheme && url.host == start.host && url.port == start.port
    }

    fileprivate func theme(_ hex: String) {
        guard let colour = UIColor(hex: hex) else { return }
        view.backgroundColor = colour
        web.backgroundColor = colour
        web.scrollView.backgroundColor = colour
        barStyle = colour.isLight ? .darkContent : .lightContent
        setNeedsStatusBarAppearanceUpdate()
    }

    /// Opens the iPhone's own save and share sheet with the member's data. The file is removed from the app afterwards.
    fileprivate func save(_ name: String, _ text: String) {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let file = folder.appendingPathComponent((name as NSString).lastPathComponent)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try Data(text.utf8).write(to: file, options: .completeFileProtection)
        } catch {
            let alert = UIAlertController(title: "The file could not be saved.", message: "Please try again.", preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default))
            return present(alert, animated: true)
        }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: folder) }
        present(sheet, animated: true)
    }

    // MARK: No connection

    fileprivate func showOffline() {
        guard offline == nil else { return }
        let box = UIView(frame: view.bounds)
        box.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        box.backgroundColor = UIColor(named: "Paper")
        let ink = UIColor(hex: "#291735")
        let title = UILabel(), text = UILabel()
        title.text = "You’re offline."
        title.font = .preferredFont(forTextStyle: .largeTitle).bold
        text.text = "Unveiled needs a connection. Check your internet, then try again."
        text.font = .preferredFont(forTextStyle: .body)
        for label in [title, text] {
            label.textColor = ink; label.textAlignment = .center; label.numberOfLines = 0; label.adjustsFontForContentSizeCategory = true
        }
        var style = UIButton.Configuration.filled()
        style.title = "Try again"
        style.cornerStyle = .capsule
        style.baseBackgroundColor = UIColor(hex: "#542280")
        style.contentInsets = .init(top: 14, leading: 34, bottom: 14, trailing: 34)
        let button = UIButton(configuration: style, primaryAction: UIAction { [weak self] _ in self?.load() }) // the notice goes once the app appears
        let stack = UIStackView(arrangedSubviews: [title, text, button])
        stack.axis = .vertical; stack.alignment = .center; stack.spacing = 14
        stack.setCustomSpacing(28, after: text)
        stack.translatesAutoresizingMaskIntoConstraints = false
        box.addSubview(stack)
        view.addSubview(box)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: box.centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: box.leadingAnchor, constant: 32),
            stack.trailingAnchor.constraint(equalTo: box.trailingAnchor, constant: -32),
        ])
        offline = box
        barStyle = .darkContent
        setNeedsStatusBarAppearanceUpdate()
        UIAccessibility.post(notification: .screenChanged, argument: title)
    }
}

extension AppViewController: WKNavigationDelegate, WKUIDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if Self.isOurs(url) {
            // A link that asks for a new window stays in the app.
            if action.targetFrame == nil { webView.load(action.request); return decisionHandler(.cancel) }
            return decisionHandler(.allow)
        }
        decisionHandler(.cancel)
        if ["https", "mailto", "tel"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        offline?.removeFromSuperview()
        offline = nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let e = error as NSError
        if e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled { return }
        if e.domain == "WebKitErrorDomain" && e.code == 102 { return } // we sent the link to Safari
        showOffline()
    }

    // The page ran out of memory in the background: start it again instead of leaving a blank screen.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }
}

/// Keeps the page's messages from holding on to the screen after it is closed.
private final class Bridge: NSObject, WKScriptMessageHandler {
    weak var owner: AppViewController?
    init(_ owner: AppViewController) { self.owner = owner }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any] else { return }
        if let colour = body["theme"] as? String { owner?.theme(colour) }
        if let name = body["save"] as? String, let text = body["text"] as? String { owner?.save(name, text) }
    }
}

extension UIColor {
    convenience init?(hex: String) {
        guard hex.hasPrefix("#"), hex.count == 7, let v = Int(hex.dropFirst(), radix: 16) else { return nil }
        self.init(red: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
    }
    var isLight: Bool {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0
        getRed(&r, green: &g, blue: &b, alpha: nil)
        return 0.299 * r + 0.587 * g + 0.114 * b > 0.6
    }
}

private extension UIFont {
    var bold: UIFont { fontDescriptor.withSymbolicTraits(.traitBold).map { UIFont(descriptor: $0, size: 0) } ?? self }
}
