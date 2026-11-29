import SwiftUI

@main
struct PencilBrowserApp: App {
    var body: some Scene {
        WindowGroup {
            BrowserView()
                .ignoresSafeArea()
                .statusBarHidden()
                .persistentSystemOverlays(.hidden)
                .defersSystemGestures(on: .horizontal)
        }
    }
}

struct BrowserView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> BrowserViewController {
        BrowserViewController(relay: RelayClient.fromInfoPlist())
    }

    func updateUIViewController(_ controller: BrowserViewController, context: Context) {}
}
