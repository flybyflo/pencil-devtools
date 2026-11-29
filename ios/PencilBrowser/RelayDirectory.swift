import Foundation
import Network
import Observation

struct DiscoveredRelay: Identifiable, Hashable, Sendable {
    let id: String
    let mac: String
    let project: String
    let projectKey: String
    let base: URL
}

@MainActor
@Observable
final class RelayDirectory {
    private(set) var relays: [DiscoveredRelay] = []
    var connected: DiscoveredRelay?
    @ObservationIgnored var onChange: (() -> Void)?
    @ObservationIgnored private var browser: NWBrowser?
    @ObservationIgnored private var known = Set(
        (UserDefaults.standard.stringArray(forKey: knownKey) ?? []).compactMap(URL.init(string:)).filter(isTailnet)
    )
    @ObservationIgnored private var probing = false

    private static let knownKey = "relayURLs"
    private static let lastKey = "lastRelayId"

    var remembersAny: Bool { !known.isEmpty }

    static var lastRelayId: String? {
        get { UserDefaults.standard.string(forKey: lastKey) }
        set { UserDefaults.standard.set(newValue, forKey: lastKey) }
    }

    func start() {
        let browser = NWBrowser(for: .bonjourWithTXTRecord(type: "_pencil-relay._tcp", domain: nil), using: .tcp)
        browser.browseResultsChangedHandler = { [weak self] results, _ in
            let advertised = results.compactMap { result -> URL? in
                guard case let .bonjour(txt) = result.metadata, let url = txt["url"] else { return nil }
                return URL(string: url)
            }
            Task { @MainActor in self?.remember(advertised) }
        }
        browser.start(queue: .main)
        self.browser = browser
        Task { [weak self] in
            while let self {
                await self.probe()
                try? await Task.sleep(for: .seconds(3))
            }
        }
    }

    private func remember(_ urls: [URL]) {
        let fresh = urls.filter { Self.isTailnet($0) && !known.contains($0) }
        guard !fresh.isEmpty else { return }
        known.formUnion(fresh)
        UserDefaults.standard.set(known.map(\.absoluteString).sorted(), forKey: Self.knownKey)
        Task { await probe() }
    }

    private func probe() async {
        guard !probing else { return }
        probing = true
        defer { probing = false }
        let bases = known
        let answers = await withTaskGroup(of: (base: URL, config: RelayConfig)?.self) { group in
            for base in bases {
                group.addTask { (try? await RelayClient(base: base).config()).map { (base, $0) } }
            }
            var answers: [(base: URL, config: RelayConfig)] = []
            for await answer in group {
                if let answer { answers.append(answer) }
            }
            return answers
        }
        remember(answers.flatMap(\.config.macs))
        var byId: [String: DiscoveredRelay] = [:]
        for (base, config) in answers.sorted(by: { $0.base.absoluteString < $1.base.absoluteString }) where byId[config.id] == nil {
            byId[config.id] = DiscoveredRelay(id: config.id, mac: config.mac, project: config.project, projectKey: config.projectKey, base: base)
        }
        let found = byId.values.sorted { ($0.mac, $0.project) < ($1.mac, $1.project) }
        guard found != relays else { return }
        relays = found
        onChange?()
    }

    private nonisolated static func isTailnet(_ url: URL) -> Bool {
        guard url.scheme == "http", let host = url.host(), let address = IPv4Address(host) else { return false }
        let octets = [UInt8](address.rawValue)
        return octets[0] == 100 && (64...127).contains(octets[1])
    }
}
