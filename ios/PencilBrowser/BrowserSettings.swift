import Foundation
import Observation

struct LibrarySite: Codable, Hashable, Identifiable {
    var id = UUID()
    var name: String
    var url: URL
}

@MainActor
@Observable
final class BrowserSettings {
    static let shared = BrowserSettings()

    var library: [LibrarySite] {
        didSet { save(library, as: Self.libraryKey) }
    }

    var desktopSites: Bool {
        didSet { UserDefaults.standard.set(desktopSites, forKey: Self.desktopKey) }
    }

    private static let libraryKey = "library"
    private static let desktopKey = "desktopSites"

    private init() {
        let stored = UserDefaults.standard.data(forKey: Self.libraryKey)
            .flatMap { try? JSONDecoder().decode([LibrarySite].self, from: $0) }
        library = stored ?? Self.starterLibrary
        desktopSites = UserDefaults.standard.bool(forKey: Self.desktopKey)
    }

    func contains(_ url: URL) -> Bool {
        library.contains { $0.url.host() == url.host() }
    }

    func add(name: String, url: URL) {
        guard !contains(url) else { return }
        library.append(LibrarySite(name: name, url: url))
    }

    func remove(_ url: URL) {
        library.removeAll { $0.url.host() == url.host() }
    }

    private func save(_ value: some Encodable, as key: String) {
        if let data = try? JSONEncoder().encode(value) { UserDefaults.standard.set(data, forKey: key) }
    }

    private static let starterLibrary: [LibrarySite] = [
        ("shadcn/ui", "https://ui.shadcn.com"),
        ("Mobbin", "https://mobbin.com"),
        ("Dribbble", "https://dribbble.com"),
        ("Godly", "https://godly.website"),
        ("Refero", "https://refero.design"),
    ].compactMap { name, raw in URL(string: raw).map { LibrarySite(name: name, url: $0) } }
}
