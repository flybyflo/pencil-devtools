import UIKit
import WebKit

@MainActor
final class BrowserViewController: UIViewController, UIPencilInteractionDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    private let relay: RelayClient
    private var appURL: URL?

    private var web: WKWebView!
    private let pane = ReferencePane()
    private let divider = UIView()
    private var paneWidth: CGFloat = 0
    private var dragStartWidth: CGFloat = 0

    private var captures: [String: Data] = [:]
    private var snips: [String: Snip] = [:]
    private var feedback: UICanvasFeedbackGenerator?

    init(relay: RelayClient) {
        self.relay = relay
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .right }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        let config = WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "pencil")
        config.userContentController.addUserScript(WKUserScript(
            source: Self.overlayScript,
            injectionTime: .atDocumentEnd,
            forMainFrameOnly: true
        ))
        web = WKWebView(frame: .zero, configuration: config)
        web.allowsLinkPreview = false
        web.isInspectable = true
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(reload), for: .valueChanged)
        web.scrollView.refreshControl = refresh
        view.addSubview(web)

        pane.onSnip = { [weak self] snip in self?.showChip(for: snip) }
        view.addSubview(pane)

        divider.backgroundColor = UIColor(white: 0.12, alpha: 1)
        let handle = UIView(frame: CGRect(x: 4, y: 0, width: 6, height: 64))
        handle.backgroundColor = UIColor(white: 0.55, alpha: 1)
        handle.layer.cornerRadius = 3
        handle.autoresizingMask = [.flexibleTopMargin, .flexibleBottomMargin]
        divider.addSubview(handle)
        divider.addGestureRecognizer(UIPanGestureRecognizer(target: self, action: #selector(dragDivider(_:))))
        view.addSubview(divider)

        let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(edgeSwipe(_:)))
        edge.edges = .right
        view.addGestureRecognizer(edge)

        view.addInteraction(UIPencilInteraction(delegate: self))

        Task { await loadApp() }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        let bounds = view.bounds
        let dividerWidth: CGFloat = paneWidth > 0 ? 14 : 0
        web.frame = CGRect(x: 0, y: 0, width: bounds.width - paneWidth - dividerWidth, height: bounds.height)
        divider.frame = CGRect(x: web.frame.maxX, y: 0, width: dividerWidth, height: bounds.height)
        divider.subviews.first?.center = CGPoint(x: dividerWidth / 2, y: bounds.midY)
        pane.frame = CGRect(x: bounds.width - paneWidth, y: 0, width: paneWidth, height: bounds.height)
    }

    // MARK: Loading the dev app

    private func loadApp() async {
        do {
            let config = try await relay.config()
            if config.appUrl == appURL, web.url?.host == config.appUrl.host {
                web.reload()
            } else {
                appURL = config.appUrl
                web.load(URLRequest(url: config.appUrl))
            }
        } catch {
            web.scrollView.refreshControl?.endRefreshing()
            showOffline("Can't reach the pencil relay at \(relay.base.absoluteString)", detail: error.localizedDescription)
        }
    }

    @objc private func reload() {
        Task { await loadApp() }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.scrollView.refreshControl?.endRefreshing()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        webView.scrollView.refreshControl?.endRefreshing()
        showOffline("Can't reach \(appURL?.absoluteString ?? "the dev server")", detail: error.localizedDescription)
    }

    private func showOffline(_ title: String, detail: String) {
        let escape = { (s: String) in s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;") }
        web.loadHTMLString("""
        <meta name="viewport" content="width=device-width">
        <body style="font:17px -apple-system;display:grid;place-items:center;height:90vh;margin:0;background:#0b0d12;color:#e8eaf0;text-align:center">
        <div><p style="font-size:22px;font-weight:600">\(escape(title))</p>
        <p style="color:#8b93a7">\(escape(detail))<br><br>In your project on the Mac, run the dev server on Wi-Fi and start the relay:<br>
        <code>~/Developer/pencil-devtools/relay/pencil-relay --thread &lt;T3 thread id&gt;</code><br><br>Then pull down to retry.</p></div>
        """, baseURL: nil)
    }

    // MARK: Pencil gestures

    func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveSqueeze squeeze: UIPencilInteraction.Squeeze) {
        guard squeeze.phase == .ended else { return }
        dispatch("pencil:send")
        if let location = squeeze.hoverPose?.location {
            if feedback == nil { feedback = UICanvasFeedbackGenerator(view: view) }
            feedback?.pathCompleted(at: location)
        }
    }

    func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveTap tap: UIPencilInteraction.Tap) {
        dispatch("pencil:undo")
    }

    private func dispatch(_ event: String, detail: [String: Any] = [:]) {
        web.callAsyncJavaScript(
            "window.dispatchEvent(new CustomEvent(name, { detail }))",
            arguments: ["name": event, "detail": detail],
            in: nil,
            in: .page,
            completionHandler: nil
        )
    }

    // MARK: Reference pane

    private func setPane(width: CGFloat, animated: Bool) {
        paneWidth = width
        view.setNeedsLayout()
        guard animated else { return }
        UIView.animate(withDuration: 0.35, delay: 0, usingSpringWithDamping: 0.9, initialSpringVelocity: 0) {
            self.view.layoutIfNeeded()
        }
    }

    @objc private func edgeSwipe(_ gesture: UIScreenEdgePanGestureRecognizer) {
        if gesture.state == .began, paneWidth > 0 {
            gesture.isEnabled = false
            gesture.isEnabled = true
            return
        }
        let pull = -gesture.translation(in: view).x
        switch gesture.state {
        case .changed:
            setPane(width: min(max(pull, 0), view.bounds.width * 0.7), animated: false)
        case .ended, .cancelled:
            let open = pull > 120 || gesture.velocity(in: view).x < -600
            setPane(width: open ? view.bounds.width * 0.45 : 0, animated: true)
        default:
            break
        }
    }

    @objc private func dragDivider(_ gesture: UIPanGestureRecognizer) {
        switch gesture.state {
        case .began:
            dragStartWidth = paneWidth
        case .changed:
            let width = dragStartWidth - gesture.translation(in: view).x
            setPane(width: min(max(width, 0), view.bounds.width * 0.7), animated: false)
        case .ended, .cancelled:
            let width = paneWidth
            let closing = width < view.bounds.width * 0.18 || gesture.velocity(in: view).x > 900
            setPane(width: closing ? 0 : max(width, view.bounds.width * 0.25), animated: true)
        default:
            break
        }
    }

    private func showChip(for snip: Snip) {
        snips[snip.id] = snip
        let size = snip.thumbnail.size
        let width = min(220, max(120, size.width))
        let chip = UIImageView(image: snip.thumbnail)
        chip.frame = CGRect(x: 0, y: 0, width: width, height: width * size.height / max(size.width, 1))
        chip.center = view.convert(CGPoint(x: snip.frameInPane.midX, y: snip.frameInPane.midY), from: pane)
        chip.contentMode = .scaleAspectFill
        chip.clipsToBounds = true
        chip.layer.cornerRadius = 12
        chip.layer.borderWidth = 3
        chip.layer.borderColor = UIColor.systemPurple.cgColor
        chip.isUserInteractionEnabled = true
        chip.accessibilityIdentifier = snip.id
        chip.addGestureRecognizer(UIPanGestureRecognizer(target: self, action: #selector(dragChip(_:))))
        chip.transform = CGAffineTransform(scaleX: 0.6, y: 0.6)
        view.addSubview(chip)
        UIView.animate(withDuration: 0.35, delay: 0, usingSpringWithDamping: 0.6, initialSpringVelocity: 0) {
            chip.transform = .identity
        }
    }

    @objc private func dragChip(_ gesture: UIPanGestureRecognizer) {
        guard let chip = gesture.view, let id = chip.accessibilityIdentifier else { return }
        switch gesture.state {
        case .began:
            UIView.animate(withDuration: 0.15) { chip.transform = CGAffineTransform(scaleX: 0.75, y: 0.75) }
        case .changed:
            let move = gesture.translation(in: view)
            chip.center = CGPoint(x: chip.center.x + move.x, y: chip.center.y + move.y)
            gesture.setTranslation(.zero, in: view)
        case .ended, .cancelled:
            let drop = gesture.location(in: web)
            let onPage = gesture.state == .ended && web.bounds.contains(drop)
            if onPage, let snip = snips[id] { pin(snip, at: drop) } else { snips[id] = nil }
            UIView.animate(withDuration: 0.25, animations: {
                chip.alpha = 0
                chip.transform = CGAffineTransform(scaleX: onPage ? 0.2 : 0.6, y: onPage ? 0.2 : 0.6)
            }, completion: { _ in chip.removeFromSuperview() })
        default:
            break
        }
    }

    private func pin(_ snip: Snip, at point: CGPoint) {
        let zoom = web.scrollView.zoomScale
        let thumb = snip.thumbnail.preparingThumbnail(of: CGSize(width: 256, height: 256 * snip.thumbnail.size.height / max(snip.thumbnail.size.width, 1)))
        let jpeg = (thumb ?? snip.thumbnail).jpegData(compressionQuality: 0.7) ?? Data()
        dispatch("pencil:reference", detail: [
            "refId": snip.id,
            "thumb": "data:image/jpeg;base64,\(jpeg.base64EncodedString())",
            "x": point.x / zoom,
            "y": point.y / zoom,
        ])
    }

    // MARK: Bridge from the overlay

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard let body = message.body as? String,
              let json = try? JSONSerialization.jsonObject(with: Data(body.utf8)) as? [String: Any],
              let type = json["type"] as? String
        else { return replyHandler(nil, "Malformed message") }
        Task {
            do {
                let reply: Any = switch type {
                case "capture": try await capture()
                case "send": try await send(json)
                case "status": try await status(json["ids"] as? [String] ?? [])
                default: throw RelayError(errorDescription: "Unknown message \(type)")
                }
                let data = try JSONSerialization.data(withJSONObject: reply)
                replyHandler(String(decoding: data, as: UTF8.self), nil)
            } catch {
                replyHandler(nil, error.localizedDescription)
            }
        }
    }

    private func capture() async throws -> [String: Any] {
        let image = try await web.takeSnapshot(configuration: nil)
        guard let png = image.pngData() else { throw RelayError(errorDescription: "Could not encode the screenshot") }
        let id = UUID().uuidString
        captures[id] = png
        return ["captureId": id]
    }

    private func send(_ json: [String: Any]) async throws -> Any {
        guard let captureId = json["captureId"] as? String, let png = captures.removeValue(forKey: captureId) else {
            throw RelayError(errorDescription: "Screenshot went missing")
        }
        let placements = json["references"] as? [[String: Any]] ?? []
        let references: [[String: Any]] = try placements.map { placement in
            guard let refId = placement["refId"] as? String, let snip = snips[refId] else {
                throw RelayError(errorDescription: "Reference image went missing")
            }
            let styles = (try? JSONSerialization.jsonObject(with: snip.stylesJSON)) ?? []
            return [
                "imagePng": "data:image/png;base64,\(snip.png.base64EncodedString())",
                "sourceUrl": snip.sourceUrl,
                "styles": styles,
                "target": placement["target"] ?? NSNull(),
            ]
        }
        let upload: [String: Any] = [
            "url": json["url"] ?? "",
            "viewport": json["viewport"] ?? [:],
            "imagePng": "data:image/png;base64,\(png.base64EncodedString())",
            "target": json["target"] ?? NSNull(),
            "references": references,
        ]
        let reply = try await relay.upload(try JSONSerialization.data(withJSONObject: upload))
        for placement in placements { if let refId = placement["refId"] as? String { snips[refId] = nil } }
        return try JSONSerialization.jsonObject(with: reply)
    }

    private func status(_ ids: [String]) async throws -> [Any] {
        var views: [Any] = []
        for id in ids {
            if let data = try await relay.status(of: id) {
                views.append(try JSONSerialization.jsonObject(with: data))
            } else {
                views.append(NSNull())
            }
        }
        return views
    }

    private static let overlayScript: String = {
        guard let url = Bundle.main.url(forResource: "overlay", withExtension: "js"),
              let source = try? String(contentsOf: url, encoding: .utf8)
        else { fatalError("overlay.js is missing from the app bundle; build with ios/install.sh") }
        return source
    }()
}
