import SwiftUI
import UIKit
import WebKit

struct PencilWebView: UIViewRepresentable {
    let url: URL

    func makeCoordinator() -> Coordinator { Coordinator(url: url) }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.userContentController.addUserScript(WKUserScript(
            source: "window.__PENCIL_APP__ = true;",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.allowsLinkPreview = false
        webView.isInspectable = true
        webView.navigationDelegate = context.coordinator
        webView.scrollView.contentInsetAdjustmentBehavior = .never

        let refresh = UIRefreshControl()
        refresh.addTarget(context.coordinator, action: #selector(Coordinator.reload(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        let pencil = UIPencilInteraction(delegate: context.coordinator)
        webView.addInteraction(pencil)

        context.coordinator.webView = webView
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    @MainActor
    final class Coordinator: NSObject, UIPencilInteractionDelegate, WKNavigationDelegate {
        let url: URL
        weak var webView: WKWebView?
        private var feedback: UICanvasFeedbackGenerator?

        init(url: URL) { self.url = url }

        func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveSqueeze squeeze: UIPencilInteraction.Squeeze) {
            guard squeeze.phase == .ended else { return }
            dispatch("pencil:send", haptic: squeeze.hoverPose?.location)
        }

        func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveTap tap: UIPencilInteraction.Tap) {
            dispatch("pencil:undo", haptic: nil)
        }

        private func dispatch(_ event: String, haptic location: CGPoint?) {
            guard let webView else { return }
            webView.evaluateJavaScript("window.dispatchEvent(new Event('\(event)'))")
            guard let location else { return }
            if feedback == nil { feedback = UICanvasFeedbackGenerator(view: webView) }
            feedback?.pathCompleted(at: location)
        }

        @objc func reload(_ sender: UIRefreshControl) {
            guard let webView else { return }
            if webView.url?.host == url.host { webView.reload() } else { webView.load(URLRequest(url: url)) }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            webView.scrollView.refreshControl?.endRefreshing()
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            webView.scrollView.refreshControl?.endRefreshing()
            webView.loadHTMLString(Self.offlinePage(url: url, error: error), baseURL: nil)
        }

        private static func offlinePage(url: URL, error: Error) -> String {
            let message = error.localizedDescription
                .replacingOccurrences(of: "&", with: "&amp;")
                .replacingOccurrences(of: "<", with: "&lt;")
            return """
            <meta name="viewport" content="width=device-width">
            <body style="font:17px -apple-system;display:grid;place-items:center;height:90vh;margin:0;background:#0b0d12;color:#e8eaf0;text-align:center">
            <div><p style="font-size:22px;font-weight:600">Can't reach \(url.absoluteString)</p>
            <p style="color:#8b93a7">\(message)<br>Start <code>pnpm dev:ipad</code> on the Mac, then pull down to retry.</p></div>
            """
        }
    }
}
