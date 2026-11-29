import UIKit
import WebKit

struct Snip {
    let id = UUID().uuidString
    let png: Data
    let thumbnail: UIImage
    let stylesJSON: Data
    let sourceUrl: String
    let frameInPane: CGRect
}

@MainActor
final class ReferencePane: UIView, UITextFieldDelegate, WKNavigationDelegate {
    var onSnip: ((Snip) -> Void)?
    var onShowSettings: (() -> Void)?

    private let web: WKWebView = {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.applicationNameForUserAgent = "Version/26.0 Mobile/15E148 Safari/604.1"
        return WKWebView(frame: .zero, configuration: config)
    }()
    private let field = UITextField()
    private let back = ReferencePane.glassButton("chevron.backward")
    private let forward = ReferencePane.glassButton("chevron.forward")
    private let library = ReferencePane.glassButton("books.vertical")
    private let settingsButton = ReferencePane.glassButton("gearshape")
    private let settings = BrowserSettings.shared
    private lazy var appliedDesktopSites = settings.desktopSites
    private let hint = UIVisualEffectView(effect: UIGlassEffect(style: .regular))
    private let marquee = CAShapeLayer()
    private let snip = UIPanGestureRecognizer()
    private let shield = PencilShield()
    private var releaseShield: Task<Void, Never>?
    private var snipStart: CGPoint?
    private static let lastURLKey = "referenceURL"

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .systemBackground
        cornerConfiguration = .uniformCorners(radius: 28)
        clipsToBounds = true

        web.allowsBackForwardNavigationGestures = true
        web.allowsLinkPreview = false
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.contentInset.bottom = 84
        web.scrollView.verticalScrollIndicatorInsets.bottom = 84
        web.scrollView.bottomEdgeEffect.style = .soft
        web.translatesAutoresizingMaskIntoConstraints = false
        let refresh = UIRefreshControl()
        refresh.addAction(UIAction { [weak self] _ in self?.web.reload() }, for: .valueChanged)
        web.scrollView.refreshControl = refresh
        addSubview(web)
        shield.translatesAutoresizingMaskIntoConstraints = false
        addSubview(shield)
        addGestureRecognizer(UIHoverGestureRecognizer(target: self, action: #selector(hovering(_:))))

        snip.addTarget(self, action: #selector(snipping(_:)))
        snip.allowedTouchTypes = [NSNumber(value: UITouch.TouchType.pencil.rawValue)]
        shield.addGestureRecognizer(snip)

        marquee.strokeColor = UIColor.systemPurple.cgColor
        marquee.fillColor = UIColor.systemPurple.withAlphaComponent(0.12).cgColor
        marquee.lineWidth = 2
        marquee.lineDashPattern = [8, 5]
        shield.layer.addSublayer(marquee)

        let bar = makeToolbar()
        addSubview(bar)
        addSubview(hint)
        makeHint()

        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: topAnchor),
            web.leadingAnchor.constraint(equalTo: leadingAnchor),
            web.trailingAnchor.constraint(equalTo: trailingAnchor),
            web.bottomAnchor.constraint(equalTo: bottomAnchor),
            shield.topAnchor.constraint(equalTo: web.topAnchor),
            shield.leadingAnchor.constraint(equalTo: web.leadingAnchor),
            shield.trailingAnchor.constraint(equalTo: web.trailingAnchor),
            shield.bottomAnchor.constraint(equalTo: web.bottomAnchor),
            bar.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 14),
            {
                let trailing = bar.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -14)
                trailing.priority = .defaultHigh
                return trailing
            }(),
            bar.bottomAnchor.constraint(equalTo: keyboardLayoutGuide.topAnchor, constant: -14),
            bar.heightAnchor.constraint(equalToConstant: 52),
            hint.topAnchor.constraint(equalTo: topAnchor, constant: 16),
            hint.centerXAnchor.constraint(equalTo: centerXAnchor),
        ])

        updateNavigation()
        keepPencilForSnipping()
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    func activate() {
        if web.url == nil, !web.isLoading {
            open(UserDefaults.standard.string(forKey: Self.lastURLKey) ?? "https://www.google.com")
        }
        showHint()
    }

    private func showHint() {
        hint.alpha = 0
        UIView.animate(withDuration: 0.3) { self.hint.alpha = 1 }
        UIView.animate(withDuration: 0.4, delay: 3.5) { self.hint.alpha = 0 }
    }

    private func makeToolbar() -> UIView {
        let container = UIVisualEffectView(effect: {
            let effect = UIGlassContainerEffect()
            effect.spacing = 10
            return effect
        }())
        container.translatesAutoresizingMaskIntoConstraints = false

        let fieldGlass = UIVisualEffectView(effect: {
            let effect = UIGlassEffect(style: .regular)
            effect.isInteractive = true
            return effect
        }())
        fieldGlass.cornerConfiguration = .capsule()
        field.placeholder = "Search or enter a website"
        field.font = .preferredFont(forTextStyle: .body)
        field.keyboardType = .webSearch
        field.autocapitalizationType = .none
        field.autocorrectionType = .no
        field.returnKeyType = .go
        field.clearButtonMode = .whileEditing
        field.textAlignment = .center
        field.delegate = self
        field.translatesAutoresizingMaskIntoConstraints = false
        fieldGlass.contentView.addSubview(field)
        NSLayoutConstraint.activate([
            field.leadingAnchor.constraint(equalTo: fieldGlass.contentView.leadingAnchor, constant: 18),
            field.trailingAnchor.constraint(equalTo: fieldGlass.contentView.trailingAnchor, constant: -12),
            field.centerYAnchor.constraint(equalTo: fieldGlass.contentView.centerYAnchor),
        ])

        back.addAction(UIAction { [weak self] _ in self?.web.goBack() }, for: .primaryActionTriggered)
        forward.addAction(UIAction { [weak self] _ in self?.web.goForward() }, for: .primaryActionTriggered)
        settingsButton.addAction(UIAction { [weak self] _ in self?.onShowSettings?() }, for: .primaryActionTriggered)
        library.showsMenuAsPrimaryAction = true
        library.menu = UIMenu(children: [UIDeferredMenuElement.uncached { [weak self] completion in
            completion(self?.libraryMenu() ?? [])
        }])

        let row = UIStackView(arrangedSubviews: [back, forward, fieldGlass, library, settingsButton])
        row.spacing = 10
        row.alignment = .fill
        row.translatesAutoresizingMaskIntoConstraints = false
        container.contentView.addSubview(row)
        NSLayoutConstraint.activate([
            row.topAnchor.constraint(equalTo: container.contentView.topAnchor),
            row.bottomAnchor.constraint(equalTo: container.contentView.bottomAnchor),
            row.leadingAnchor.constraint(equalTo: container.contentView.leadingAnchor),
            row.trailingAnchor.constraint(equalTo: container.contentView.trailingAnchor),
            back.widthAnchor.constraint(equalTo: back.heightAnchor),
            forward.widthAnchor.constraint(equalTo: forward.heightAnchor),
            library.widthAnchor.constraint(equalTo: library.heightAnchor),
            settingsButton.widthAnchor.constraint(equalTo: settingsButton.heightAnchor),
        ])
        return container
    }

    private func makeHint() {
        hint.cornerConfiguration = .capsule()
        hint.translatesAutoresizingMaskIntoConstraints = false
        hint.alpha = 0
        hint.isUserInteractionEnabled = false
        let label = UILabel()
        label.text = "Draw a box with the Pencil to snip"
        label.font = .preferredFont(forTextStyle: .subheadline)
        label.translatesAutoresizingMaskIntoConstraints = false
        hint.contentView.addSubview(label)
        NSLayoutConstraint.activate([
            label.topAnchor.constraint(equalTo: hint.contentView.topAnchor, constant: 10),
            label.bottomAnchor.constraint(equalTo: hint.contentView.bottomAnchor, constant: -10),
            label.leadingAnchor.constraint(equalTo: hint.contentView.leadingAnchor, constant: 18),
            label.trailingAnchor.constraint(equalTo: hint.contentView.trailingAnchor, constant: -18),
        ])
    }

    private static func glassButton(_ symbol: String) -> UIButton {
        var config = UIButton.Configuration.glass()
        config.image = UIImage(systemName: symbol)
        config.cornerStyle = .capsule
        return UIButton(configuration: config)
    }

    private func keepPencilForSnipping() {
        let fingers = [NSNumber(value: UITouch.TouchType.direct.rawValue)]
        func walk(_ view: UIView) {
            for recognizer in view.gestureRecognizers ?? [] where recognizer !== snip {
                recognizer.allowedTouchTypes = fingers
            }
            view.subviews.forEach(walk)
        }
        walk(web)
    }

    private func updateNavigation() {
        back.isEnabled = web.canGoBack
        forward.isEnabled = web.canGoForward
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let compact = bounds.width < 420
        back.isHidden = compact
        forward.isHidden = compact
    }

    var currentPage: (title: String, url: URL)? {
        guard let url = web.url, url.host() != nil else { return nil }
        let title = web.title.flatMap { $0.isEmpty ? nil : $0 } ?? url.host() ?? url.absoluteString
        return (title, url)
    }

    func open(_ url: URL) {
        web.load(URLRequest(url: url))
    }

    func applySettings() {
        guard appliedDesktopSites != settings.desktopSites else { return }
        appliedDesktopSites = settings.desktopSites
        web.reload()
    }

    func signOutEverywhere() async {
        let store = web.configuration.websiteDataStore
        await store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast)
        web.reload()
    }

    private func libraryMenu() -> [UIMenuElement] {
        let sites = settings.library.map { site in
            UIAction(title: site.name, subtitle: site.url.host(), image: UIImage(systemName: "globe")) { [weak self] _ in
                self?.open(site.url)
            }
        }
        var manage: [UIMenuElement] = []
        if let page = currentPage {
            if settings.contains(page.url) {
                manage.append(UIAction(title: "Remove from Library", image: UIImage(systemName: "minus.circle"), attributes: .destructive) { [weak self] _ in
                    self?.settings.remove(page.url)
                })
            } else {
                manage.append(UIAction(title: "Add to Library", subtitle: page.url.host(), image: UIImage(systemName: "plus.circle")) { [weak self] _ in
                    self?.settings.add(name: page.title, url: page.url)
                })
            }
        }
        manage.append(UIAction(title: "Edit Library…", image: UIImage(systemName: "slider.horizontal.3")) { [weak self] _ in
            self?.onShowSettings?()
        })
        return [UIMenu(options: .displayInline, children: sites), UIMenu(options: .displayInline, children: manage)]
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        preferences: WKWebpagePreferences,
        decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy, WKWebpagePreferences) -> Void
    ) {
        preferences.preferredContentMode = settings.desktopSites ? .desktop : .mobile
        decisionHandler(.allow, preferences)
    }

    private func open(_ input: String) {
        let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        let looksLikeAddress = !text.contains(" ") && text.contains(".")
        let url: URL? = if looksLikeAddress {
            URL(string: text.hasPrefix("http") ? text : "https://\(text)")
        } else {
            URL(string: "https://www.google.com/search")?.appending(queryItems: [URLQueryItem(name: "q", value: text)])
        }
        if let url { web.load(URLRequest(url: url)) }
    }

    func textFieldDidBeginEditing(_ textField: UITextField) {
        textField.textAlignment = .natural
        textField.text = web.url?.absoluteString
        textField.selectAll(nil)
    }

    func textFieldDidEndEditing(_ textField: UITextField) {
        textField.textAlignment = .center
        textField.text = web.url?.host()
    }

    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        open(textField.text ?? "")
        textField.resignFirstResponder()
        return true
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        updateNavigation()
        keepPencilForSnipping()
        if !field.isEditing { field.text = webView.url?.host() }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        updateNavigation()
        keepPencilForSnipping()
        webView.scrollView.refreshControl?.endRefreshing()
        if let url = webView.url?.absoluteString { UserDefaults.standard.set(url, forKey: Self.lastURLKey) }
    }

    @objc private func hovering(_ gesture: UIHoverGestureRecognizer) {
        let hovering = gesture.state == .began || gesture.state == .changed
        if hovering, gesture.zOffset <= 0.5 {
            releaseShield?.cancel()
            shield.pencilNearby = true
        } else if shield.pencilNearby {
            scheduleShieldRelease()
        }
    }

    private func scheduleShieldRelease() {
        releaseShield?.cancel()
        releaseShield = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(800))
            guard let self, !Task.isCancelled else { return }
            if snipStart != nil {
                scheduleShieldRelease()
            } else {
                shield.pencilNearby = false
            }
        }
    }

    @objc private func snipping(_ gesture: UIPanGestureRecognizer) {
        let point = gesture.location(in: web)
        switch gesture.state {
        case .began:
            releaseShield?.cancel()
            let moved = gesture.translation(in: web)
            snipStart = CGPoint(x: point.x - moved.x, y: point.y - moved.y)
        case .changed:
            guard let start = snipStart else { return }
            marquee.path = UIBezierPath(roundedRect: rect(from: start, to: point), cornerRadius: 6).cgPath
        case .ended:
            guard let start = snipStart else { return }
            marquee.path = nil
            snipStart = nil
            scheduleShieldRelease()
            let area = rect(from: start, to: point).intersection(web.bounds)
            guard !area.isNull, area.width >= 24, area.height >= 24 else { return }
            Task { await capture(area) }
        default:
            marquee.path = nil
            snipStart = nil
            scheduleShieldRelease()
        }
    }

    private func rect(from a: CGPoint, to b: CGPoint) -> CGRect {
        CGRect(x: min(a.x, b.x), y: min(a.y, b.y), width: abs(a.x - b.x), height: abs(a.y - b.y))
    }

    private func capture(_ area: CGRect) async {
        let config = WKSnapshotConfiguration()
        config.rect = area
        config.snapshotWidth = NSNumber(value: Double(min(area.width, 900)))
        guard let image = try? await web.takeSnapshot(configuration: config), let png = image.pngData() else { return }
        let styles = (try? await web.callAsyncJavaScript(
            Self.stylesScript,
            arguments: ["x": area.minX, "y": area.minY, "w": area.width, "h": area.height],
            contentWorld: .defaultClient
        )) as? String ?? "[]"
        onSnip?(Snip(
            png: png,
            thumbnail: image,
            stylesJSON: Data(styles.utf8),
            sourceUrl: web.url?.absoluteString ?? "",
            frameInPane: convert(area, from: web)
        ))
    }

    private static let stylesScript = """
    const vv = window.visualViewport;
    const s = vv ? vv.scale : 1;
    const ox = vv ? vv.offsetLeft : 0;
    const oy = vv ? vv.offsetTop : 0;
    const r = { left: ox + x / s, top: oy + y / s, right: ox + (x + w) / s, bottom: oy + (y + h) / s };
    const seen = new Set();
    for (let i = 0; i <= 6; i++) {
      for (let j = 0; j <= 6; j++) {
        const px = r.left + (r.right - r.left) * i / 6;
        const py = r.top + (r.bottom - r.top) * j / 6;
        for (const el of document.elementsFromPoint(px, py)) seen.add(el);
      }
    }
    const props = ["display", "font-family", "font-size", "font-weight", "line-height", "letter-spacing", "text-transform",
      "color", "background-color", "background-image", "border", "border-radius", "padding", "gap", "box-shadow"];
    const skip = new Set(["none", "normal", "0px", "auto", "rgba(0, 0, 0, 0)", "0px none rgb(0, 0, 0)"]);
    const out = [...seen]
      .filter((el) => el !== document.documentElement && el !== document.body)
      .map((el) => {
        const b = el.getBoundingClientRect();
        const ix = Math.max(0, Math.min(b.right, r.right) - Math.max(b.left, r.left));
        const iy = Math.max(0, Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top));
        return { el, b, area: ix * iy };
      })
      .filter((e) => e.area > 0)
      .sort((a, b) => b.area - a.area)
      .slice(0, 12)
      .map(({ el, b }) => {
        const cs = getComputedStyle(el);
        const text = (el.textContent || "").trim().slice(0, 40);
        const o = {
          element: el.localName + (el.classList[0] ? "." + el.classList[0] : "") + (text ? ` "${text}"` : ""),
          size: `${Math.round(b.width)}x${Math.round(b.height)}`,
        };
        for (const p of props) {
          const v = cs.getPropertyValue(p);
          if (v && !skip.has(v)) o[p] = v.length > 200 ? v.slice(0, 200) : v;
        }
        return o;
      });
    return JSON.stringify(out);
    """
}

private final class PencilShield: UIView {
    var pencilNearby = false

    override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
        guard super.point(inside: point, with: event) else { return false }
        return pencilNearby || event?.allTouches?.contains { $0.type == .pencil } == true
    }
}
