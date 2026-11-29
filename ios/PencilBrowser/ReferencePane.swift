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

    private let field = UITextField()
    private let web = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
    private let marquee = CAShapeLayer()
    private var snipStart: CGPoint?
    private static let lastURLKey = "referenceURL"

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .secondarySystemBackground
        clipsToBounds = true

        field.borderStyle = .roundedRect
        field.placeholder = "Search or enter a website"
        field.keyboardType = .webSearch
        field.autocapitalizationType = .none
        field.autocorrectionType = .no
        field.returnKeyType = .go
        field.clearButtonMode = .whileEditing
        field.delegate = self
        addSubview(field)

        web.allowsBackForwardNavigationGestures = true
        web.allowsLinkPreview = false
        web.navigationDelegate = self
        web.scrollView.panGestureRecognizer.allowedTouchTypes = [NSNumber(value: UITouch.TouchType.direct.rawValue)]
        addSubview(web)

        let snip = UIPanGestureRecognizer(target: self, action: #selector(snipping(_:)))
        snip.allowedTouchTypes = [NSNumber(value: UITouch.TouchType.pencil.rawValue)]
        web.addGestureRecognizer(snip)

        marquee.strokeColor = UIColor.systemPurple.cgColor
        marquee.fillColor = UIColor.systemPurple.withAlphaComponent(0.12).cgColor
        marquee.lineWidth = 2
        marquee.lineDashPattern = [8, 5]
        web.layer.addSublayer(marquee)

        let start = UserDefaults.standard.string(forKey: Self.lastURLKey) ?? "https://www.google.com"
        open(start)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func layoutSubviews() {
        super.layoutSubviews()
        field.frame = CGRect(x: 12, y: 12, width: bounds.width - 24, height: 40)
        web.frame = CGRect(x: 0, y: 64, width: bounds.width, height: bounds.height - 64)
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

    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        open(textField.text ?? "")
        textField.resignFirstResponder()
        return true
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let url = webView.url?.absoluteString else { return }
        if !field.isEditing { field.text = url }
        UserDefaults.standard.set(url, forKey: Self.lastURLKey)
    }

    @objc private func snipping(_ gesture: UIPanGestureRecognizer) {
        let point = gesture.location(in: web)
        switch gesture.state {
        case .began:
            snipStart = point
        case .changed:
            guard let start = snipStart else { return }
            marquee.path = UIBezierPath(roundedRect: rect(from: start, to: point), cornerRadius: 6).cgPath
        case .ended:
            guard let start = snipStart else { return }
            marquee.path = nil
            snipStart = nil
            let area = rect(from: start, to: point)
            guard area.width >= 24, area.height >= 24 else { return }
            Task { await capture(area) }
        default:
            marquee.path = nil
            snipStart = nil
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
