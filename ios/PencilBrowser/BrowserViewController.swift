import SwiftUI
import UIKit
import WebKit

@MainActor
final class BrowserViewController: UIViewController, UIPencilInteractionDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    private let directory = RelayDirectory()
    private var relay: RelayClient? { directory.connected.map { RelayClient(base: $0.base) } }
    private var appURL: URL?
    private var page = Page.offline
    private var loadGeneration = 0

    private enum Page {
        case offline
        case fetchingConfig(generation: Int)
        case navigating(WKNavigation?, key: String)
        case shown(key: String, origin: String?)
    }

    private var web: WKWebView!
    private let pane = ReferencePane()
    private let divider = UIView()
    private let handle = UIVisualEffectView(effect: {
        let effect = UIGlassEffect(style: .regular)
        effect.isInteractive = true
        return effect
    }())
    private var paneWidth: CGFloat = 0
    private var dragStartWidth: CGFloat = 0
    private var minimumPaneWidth: CGFloat { min(360, view.bounds.width * 0.7) }

    private let queuePanel = UIVisualEffectView(effect: UIGlassEffect(style: .regular))
    private var queueHost: UIHostingController<QueueView>?
    private lazy var queueModel = QueueModel { [weak self] in self?.relay }
    private var queueReveal: CGFloat = 0

    private var captures: [String: (png: Data, projectKey: String)] = [:]
    private var snips: [String: Snip] = [:]
    private var feedback: UICanvasFeedbackGenerator?

    init() {
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { [.left, .right] }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        let config = WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(WeakBridge(self), contentWorld: Self.world, name: "pencil")
        config.userContentController.addUserScript(WKUserScript(
            source: Self.overlayScript,
            injectionTime: .atDocumentEnd,
            forMainFrameOnly: true,
            in: Self.world
        ))
        web = WKWebView(frame: .zero, configuration: config)
        web.allowsLinkPreview = false
        web.isInspectable = true
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        let fingers = [NSNumber(value: UITouch.TouchType.direct.rawValue)]
        web.scrollView.panGestureRecognizer.allowedTouchTypes = fingers
        web.scrollView.pinchGestureRecognizer?.allowedTouchTypes = fingers
        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(reload), for: .valueChanged)
        web.scrollView.refreshControl = refresh
        view.addSubview(web)

        pane.onSnip = { [weak self] snip in self?.showChip(for: snip) }
        pane.onShowSettings = { [weak self] in self?.showSettings() }
        view.addSubview(pane)

        handle.cornerConfiguration = .capsule()
        handle.isUserInteractionEnabled = false
        divider.addSubview(handle)
        divider.addGestureRecognizer(UIPanGestureRecognizer(target: self, action: #selector(dragDivider(_:))))
        view.addSubview(divider)

        let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(edgeSwipe(_:)))
        edge.edges = .right
        view.addGestureRecognizer(edge)

        queuePanel.cornerConfiguration = .uniformCorners(radius: 28)
        queuePanel.clipsToBounds = true
        queuePanel.isHidden = true
        view.addSubview(queuePanel)
        let leftEdge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(queueSwipe(_:)))
        leftEdge.edges = .left
        view.addGestureRecognizer(leftEdge)

        view.addInteraction(UIPencilInteraction(delegate: self))

        directory.onChange = { [weak self] in self?.relaysChanged() }
        directory.start()
        showOffline("Looking for your Mac…", detail: "")
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(5))
            if let self, directory.connected == nil { showNoMac() }
        }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        let bounds = view.bounds
        paneWidth = min(paneWidth, bounds.width * 0.7)
        let open = paneWidth > 0
        pane.isHidden = !open
        let gap: CGFloat = open ? 24 : 0
        let inset: CGFloat = open ? 10 : 0
        web.frame = CGRect(x: 0, y: 0, width: bounds.width - paneWidth - gap, height: bounds.height)
        divider.frame = CGRect(x: web.frame.maxX, y: 0, width: gap, height: bounds.height)
        handle.bounds = CGRect(x: 0, y: 0, width: 8, height: 72)
        handle.center = CGPoint(x: gap / 2, y: bounds.midY)
        handle.alpha = open ? 1 : 0
        pane.frame = CGRect(x: bounds.width - paneWidth, y: inset, width: max(paneWidth - inset, 0), height: bounds.height - inset * 2)
        let queueWidth = min(440, bounds.width * 0.5)
        queuePanel.frame = CGRect(x: -queueWidth + (queueWidth + 10) * queueReveal, y: 10, width: queueWidth, height: bounds.height - 20)
        queuePanel.isHidden = queueReveal == 0
    }

    private func relaysChanged() {
        if let connected = directory.connected {
            if let fresh = directory.relays.first(where: { $0.id == connected.id }), fresh != connected || isOffline { connect(fresh) }
            return
        }
        if let preferred = directory.relays.first(where: { $0.id == RelayDirectory.lastRelayId }) ?? directory.relays.first {
            if RelayDirectory.lastRelayId == nil { RelayDirectory.lastRelayId = preferred.id }
            connect(preferred)
        }
    }

    private func use(_ found: DiscoveredRelay) {
        RelayDirectory.lastRelayId = found.id
        connect(found)
    }

    private func connect(_ found: DiscoveredRelay) {
        directory.connected = found
        appURL = nil
        Task { await loadApp() }
    }

    private var isOffline: Bool {
        if case .offline = page { true } else { false }
    }

    private func showNoMac() {
        let firstTime = directory.remembersAny ? "" : " The first time, join the same Wi-Fi as the Mac so the iPad can find it."
        showOffline("No Mac found", detail: "Start the relay on a Mac in your tailnet, and keep Tailscale connected on this iPad.\(firstTime)")
    }

    // MARK: Loading the dev app

    private func loadApp() async {
        guard let connected = directory.connected else {
            web.scrollView.refreshControl?.endRefreshing()
            showNoMac()
            return
        }
        let relay = RelayClient(base: connected.base)
        loadGeneration += 1
        let generation = loadGeneration
        page = .fetchingConfig(generation: generation)
        do {
            let config = try await relay.config()
            guard loadGeneration == generation else { return }
            let navigation: WKNavigation?
            if config.appUrl == appURL, Self.origin(of: web.url) == Self.origin(of: config.appUrl) {
                navigation = web.reload()
            } else {
                appURL = config.appUrl
                navigation = web.load(URLRequest(url: config.appUrl))
            }
            page = .navigating(navigation, key: config.projectKey)
        } catch {
            guard loadGeneration == generation else { return }
            web.scrollView.refreshControl?.endRefreshing()
            showOffline("Can't reach the pencil relay at \(relay.base.absoluteString)", detail: error.localizedDescription)
        }
    }

    @objc private func reload() {
        Task { await loadApp() }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.scrollView.refreshControl?.endRefreshing()
        if case let .navigating(expected?, key) = page, expected === navigation { page = .shown(key: key, origin: Self.origin(of: webView.url)) }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        webView.scrollView.refreshControl?.endRefreshing()
        if (error as NSError).code == NSURLErrorCancelled { return }
        if case let .navigating(expected, _) = page, expected !== navigation { return }
        showOffline("Can't reach \(appURL?.absoluteString ?? "the dev server")", detail: error.localizedDescription)
    }

    private func showOffline(_ title: String, detail: String) {
        page = .offline
        let escape = { (s: String) in s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;") }
        web.loadHTMLString("""
        <meta name="viewport" content="width=device-width">
        <body style="font:17px -apple-system;display:grid;place-items:center;height:90vh;margin:0;background:#0b0d12;color:#e8eaf0;text-align:center">
        <div><p style="font-size:22px;font-weight:600">\(escape(title))</p>
        <p style="color:#8b93a7">\(escape(detail))<br><br>In your project on a Mac, run the dev server on its Tailscale address and start the relay:<br>
        <code>~/Developer/pencil-devtools/relay/pencil-relay --thread &lt;T3 thread id&gt;</code><br><br>Then pull down to retry.</p></div>
        """, baseURL: nil)
    }

    // MARK: Pencil gestures

    func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveSqueeze squeeze: UIPencilInteraction.Squeeze) {
        guard squeeze.phase == .ended else { return }
        callOverlay("window.__pencil?.send()")
        if let location = squeeze.hoverPose?.location {
            if feedback == nil { feedback = UICanvasFeedbackGenerator(view: view) }
            feedback?.pathCompleted(at: location)
        }
    }

    func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveTap tap: UIPencilInteraction.Tap) {
        callOverlay("window.__pencil?.undo()")
    }

    private func callOverlay(_ script: String, arguments: [String: Any] = [:]) {
        web.callAsyncJavaScript(script, arguments: arguments, in: nil, in: Self.world, completionHandler: nil)
    }

    // MARK: Requests panel

    @objc private func queueSwipe(_ gesture: UIScreenEdgePanGestureRecognizer) {
        let width = min(440, view.bounds.width * 0.5)
        let pull = gesture.translation(in: view).x
        switch gesture.state {
        case .began:
            mountQueue()
        case .changed:
            queueReveal = min(max(pull / width, 0), 1)
            view.setNeedsLayout()
        case .ended, .cancelled:
            let open = pull > 100 || gesture.velocity(in: view).x > 600
            setQueue(open: open)
        default:
            break
        }
    }

    private func mountQueue() {
        guard queueHost == nil else { return }
        let host = UIHostingController(rootView: QueueView(model: queueModel, close: { [weak self] in self?.setQueue(open: false) }))
        host.view.backgroundColor = .clear
        addChild(host)
        host.view.frame = queuePanel.contentView.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        queuePanel.contentView.addSubview(host.view)
        host.didMove(toParent: self)
        queueHost = host
    }

    private func setQueue(open: Bool) {
        if open { mountQueue() }
        queueReveal = open ? 1 : 0
        view.setNeedsLayout()
        UIView.animate(withDuration: 0.4, delay: 0, usingSpringWithDamping: 0.88, initialSpringVelocity: 0, animations: {
            self.view.layoutIfNeeded()
        }, completion: { _ in
            guard !open, self.queueReveal == 0, let host = self.queueHost else { return }
            host.willMove(toParent: nil)
            host.view.removeFromSuperview()
            host.removeFromParent()
            self.queueHost = nil
        })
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
            setPane(width: open ? max(view.bounds.width * 0.45, minimumPaneWidth) : 0, animated: true)
            if open { pane.activate() }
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
            setPane(width: closing ? 0 : max(width, minimumPaneWidth), animated: true)
        default:
            break
        }
    }

    private func showChip(for snip: Snip) {
        snips[snip.id] = snip
        let size = snip.thumbnail.size
        let width = min(220, max(120, size.width))
        let imageHeight = width * size.height / max(size.width, 1)
        let chip = UIVisualEffectView(effect: UIGlassEffect(style: .regular))
        chip.frame = CGRect(x: 0, y: 0, width: width + 12, height: imageHeight + 12)
        chip.center = view.convert(CGPoint(x: snip.frameInPane.midX, y: snip.frameInPane.midY), from: pane)
        chip.cornerConfiguration = .uniformCorners(radius: 20)
        let image = UIImageView(image: snip.thumbnail)
        image.frame = CGRect(x: 6, y: 6, width: width, height: imageHeight)
        image.contentMode = .scaleAspectFill
        image.clipsToBounds = true
        image.cornerConfiguration = .uniformCorners(radius: 14)
        chip.contentView.addSubview(image)
        chip.layer.shadowColor = UIColor.black.cgColor
        chip.layer.shadowOpacity = 0.3
        chip.layer.shadowRadius = 16
        chip.layer.shadowOffset = CGSize(width: 0, height: 8)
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
            UIView.animate(withDuration: 0.15) { chip.transform = CGAffineTransform(scaleX: 1.04, y: 1.04) }
        case .changed:
            let move = gesture.translation(in: view)
            chip.center = CGPoint(x: chip.center.x + move.x, y: chip.center.y + move.y)
            gesture.setTranslation(.zero, in: view)
        case .ended, .cancelled:
            let drop = gesture.location(in: web)
            let onPage = gesture.state == .ended && web.bounds.contains(drop)
            if onPage, let snip = snips[id] {
                chip.transform = .identity
                let imageFrame = chip.convert(chip.bounds.insetBy(dx: 6, dy: 6), to: web)
                pin(snip, frame: imageFrame)
                UIView.animate(withDuration: 0.2, delay: 0.05, animations: { chip.alpha = 0 }, completion: { _ in chip.removeFromSuperview() })
            } else {
                snips[id] = nil
                UIView.animate(withDuration: 0.25, animations: {
                    chip.alpha = 0
                    chip.transform = CGAffineTransform(scaleX: 0.6, y: 0.6)
                }, completion: { _ in chip.removeFromSuperview() })
            }
        default:
            break
        }
    }

    private func pin(_ snip: Snip, frame: CGRect) {
        let zoom = web.scrollView.zoomScale
        let image = snip.thumbnail
        let width = min(image.size.width, 1000)
        let scaled = image.preparingThumbnail(of: CGSize(width: width, height: width * image.size.height / max(image.size.width, 1))) ?? image
        let jpeg = scaled.jpegData(compressionQuality: 0.85) ?? Data()
        callOverlay("window.__pencil?.reference(detail)", arguments: ["detail": [
            "refId": snip.id,
            "image": "data:image/jpeg;base64,\(jpeg.base64EncodedString())",
            "x": frame.minX / zoom,
            "y": frame.minY / zoom,
            "width": frame.width / zoom,
            "height": frame.height / zoom,
        ] as [String: Any]])
    }

    private func showSettings() {
        let settingsView = SettingsView(
            settings: BrowserSettings.shared,
            currentPage: pane.currentPage,
            directory: directory,
            use: { [weak self] found in self?.use(found) },
            open: { [weak self] url in self?.pane.open(url) },
            signOutEverywhere: { [weak self] in await self?.pane.signOutEverywhere() },
            closed: { [weak self] in self?.pane.applySettings() }
        )
        let host = UIHostingController(rootView: settingsView)
        host.modalPresentationStyle = .formSheet
        present(host, animated: true)
    }

    // MARK: Bridge from the overlay

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let body = message.body as? String,
              let json = try? JSONSerialization.jsonObject(with: Data(body.utf8)) as? [String: Any],
              let type = json["type"] as? String
        else { return replyHandler(nil, "Malformed message") }
        Task {
            do {
                let reply: Any = switch type {
                case "capture": try await capture(json)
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

    private func capture(_ json: [String: Any]) async throws -> [String: Any] {
        if json["mode"] as? String == "visible" { return ["captureIds": [try await snapshot()]] }
        let areas = (json["areas"] as? [[String: Any]] ?? []).map { area in
            CGRect(
                x: (area["x"] as? NSNumber)?.doubleValue ?? 0,
                y: (area["y"] as? NSNumber)?.doubleValue ?? 0,
                width: (area["width"] as? NSNumber)?.doubleValue ?? 0,
                height: (area["height"] as? NSNumber)?.doubleValue ?? 0
            )
        }
        let scrollView = web.scrollView
        let saved = (zoom: scrollView.zoomScale, offset: scrollView.contentOffset)
        let cover = UIImageView(image: try await web.takeSnapshot(configuration: nil))
        cover.frame = web.frame
        view.insertSubview(cover, aboveSubview: web)

        var ids: [String] = []
        var failure: Error?
        let base = scrollView.minimumZoomScale
        let zoomed = abs(scrollView.zoomScale - base) > 0.01
        scrollView.setZoomScale(base, animated: false)
        if zoomed { try? await Task.sleep(for: .milliseconds(350)) }
        for area in areas {
            let maxY = max(0, scrollView.contentSize.height - scrollView.bounds.height)
            scrollView.setContentOffset(CGPoint(x: 0, y: min(area.minY * base, maxY)), animated: false)
            try? await Task.sleep(for: .milliseconds(300))
            do {
                ids.append(try await snapshot())
            } catch {
                failure = error
                break
            }
        }

        scrollView.setZoomScale(saved.zoom, animated: false)
        scrollView.setContentOffset(saved.offset, animated: false)
        try? await Task.sleep(for: .milliseconds(150))
        if scrollView.zoomScale != saved.zoom { scrollView.setZoomScale(saved.zoom, animated: false) }
        if scrollView.contentOffset != saved.offset { scrollView.setContentOffset(saved.offset, animated: false) }
        UIView.animate(withDuration: 0.2, animations: { cover.alpha = 0 }, completion: { _ in cover.removeFromSuperview() })

        if let failure { throw failure }
        return ["captureIds": ids]
    }

    private func shownProjectKey() throws -> String {
        switch page {
        case let .shown(key, origin) where origin == Self.origin(of: web.url):
            return key
        case .shown:
            throw RelayError(errorDescription: "This page isn't the project's app, so the note has nowhere to go. Pull down to go back to it.")
        case .fetchingConfig, .navigating:
            throw RelayError(errorDescription: "The page is still loading from the Mac. Draw the note again once it shows.")
        case .offline:
            throw RelayError(errorDescription: "No page from a Mac is showing. Pull down to reload, then draw the note again.")
        }
    }

    private static func origin(of url: URL?) -> String? {
        guard let url, let scheme = url.scheme, let host = url.host() else { return nil }
        return "\(scheme)://\(host):\(url.port ?? (scheme == "https" ? 443 : 80))"
    }

    private func snapshot() async throws -> String {
        let projectKey = try shownProjectKey()
        let image = try await web.takeSnapshot(configuration: nil)
        guard (try? shownProjectKey()) == projectKey else { throw RelayError(errorDescription: "The page changed while sending. Draw the note again.") }
        guard let png = image.pngData() else { throw RelayError(errorDescription: "Could not encode the screenshot") }
        let id = UUID().uuidString
        captures[id] = (png, projectKey)
        return id
    }

    private func send(_ json: [String: Any]) async throws -> Any {
        let shotRequests = json["shots"] as? [[String: Any]] ?? []
        let taken = try shotRequests.map { shot in
            guard let captureId = shot["captureId"] as? String, let capture = captures.removeValue(forKey: captureId) else {
                throw RelayError(errorDescription: "Screenshot went missing")
            }
            return (shot: shot, capture: capture)
        }
        guard let projectKey = taken.first?.capture.projectKey, taken.allSatisfy({ $0.capture.projectKey == projectKey }) else {
            throw RelayError(errorDescription: "The page changed while sending. Draw the note again.")
        }
        let shots: [[String: Any]] = taken.map { shot, capture in
            [
                "imagePng": "data:image/png;base64,\(capture.png.base64EncodedString())",
                "scrollY": shot["scrollY"] ?? 0,
                "target": shot["target"] ?? NSNull(),
            ]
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
        guard let relay else { throw RelayError(errorDescription: "Not connected to a Mac. Start the relay on a Mac in your tailnet.") }
        let upload: [String: Any] = [
            "clientId": json["clientId"] ?? "",
            "projectKey": projectKey,
            "url": json["url"] ?? "",
            "viewport": json["viewport"] ?? [:],
            "shots": shots,
            "references": references,
        ]
        let reply = try await relay.upload(try JSONSerialization.data(withJSONObject: upload))
        for placement in placements { if let refId = placement["refId"] as? String { snips[refId] = nil } }
        return try JSONSerialization.jsonObject(with: reply)
    }

    private func status(_ ids: [String]) async throws -> [Any] {
        var views: [Any] = []
        for id in ids {
            guard let relay else { throw RelayError(errorDescription: "Not connected to a Mac.") }
            if let data = try await relay.status(of: id) {
                views.append(try JSONSerialization.jsonObject(with: data))
            } else {
                views.append(NSNull())
            }
        }
        return views
    }

    private static let world = WKContentWorld.world(name: "pencil")

    private static let overlayScript: String = {
        guard let url = Bundle.main.url(forResource: "overlay", withExtension: "js"),
              let source = try? String(contentsOf: url, encoding: .utf8)
        else { fatalError("overlay.js is missing from the app bundle; build with ios/install.sh") }
        return source
    }()
}

private final class WeakBridge: NSObject, WKScriptMessageHandlerWithReply {
    private weak var target: (any WKScriptMessageHandlerWithReply)?

    init(_ target: any WKScriptMessageHandlerWithReply) {
        self.target = target
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard let target else { return replyHandler(nil, "The app is gone") }
        target.userContentController(userContentController, didReceive: message, replyHandler: replyHandler)
    }
}
