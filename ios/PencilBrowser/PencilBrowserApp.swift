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
        BrowserViewController()
    }

    func updateUIViewController(_ controller: BrowserViewController, context: Context) {}
}
