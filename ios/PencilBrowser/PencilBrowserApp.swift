import SwiftUI

@main
struct PencilBrowserApp: App {
    var body: some Scene {
        WindowGroup {
            PencilWebView(url: Self.devServerURL)
                .ignoresSafeArea()
                .statusBarHidden()
                .persistentSystemOverlays(.hidden)
        }
    }

    static let devServerURL: URL = {
        let raw = Bundle.main.object(forInfoDictionaryKey: "PencilURL") as? String ?? ""
        guard let url = URL(string: raw) else { fatalError("PencilURL in Info.plist is not a URL: \(raw)") }
        return url
    }()
}
