import Foundation
import Network
import Observation
import Security

struct DiscoveredRelay: Identifiable, Hashable, Sendable {
    let id: String
    let mac: String
    let project: String
    var base: URL?
}

@MainActor
@Observable
final class RelayDirectory {
    private(set) var relays: [DiscoveredRelay] = []
    var connectedId: String?
    @ObservationIgnored var onChange: (() -> Void)?
    @ObservationIgnored private var browser: NWBrowser?
    @ObservationIgnored private var resolving: [String: NWConnection] = [:]

    func start() {
        let browser = NWBrowser(for: .bonjourWithTXTRecord(type: "_pencil-relay._tcp", domain: nil), using: .tcp)
        browser.browseResultsChangedHandler = { [weak self] results, _ in
            Task { @MainActor in self?.update(results) }
        }
        browser.start(queue: .main)
        self.browser = browser
    }

    func isPaired(_ relay: DiscoveredRelay) -> Bool {
        PairingStore.token(for: relay.id) != nil
    }

    private func update(_ results: Set<NWBrowser.Result>) {
        var next: [DiscoveredRelay] = []
        for result in results {
            guard case let .bonjour(txt) = result.metadata, let id = txt["id"] else { continue }
            let known = relays.first { $0.id == id }
            next.append(DiscoveredRelay(id: id, mac: txt["mac"] ?? "Mac", project: txt["project"] ?? "", base: known?.base))
            if known?.base == nil { resolve(id: id, endpoint: result.endpoint) }
        }
        relays = next.sorted { ($0.mac, $0.project) < ($1.mac, $1.project) }
        onChange?()
    }

    private func resolve(id: String, endpoint: NWEndpoint) {
        guard resolving[id] == nil else { return }
        let parameters = NWParameters.tcp
        if let ip = parameters.defaultProtocolStack.internetProtocol as? NWProtocolIP.Options { ip.version = .v4 }
        let connection = NWConnection(to: endpoint, using: parameters)
        resolving[id] = connection
        connection.stateUpdateHandler = { [weak self] state in
            Task { @MainActor in self?.resolved(id: id, connection: connection, state: state) }
        }
        connection.start(queue: .main)
    }

    private func resolved(id: String, connection: NWConnection, state: NWConnection.State) {
        switch state {
        case .ready:
            if case let .hostPort(host, port) = connection.currentPath?.remoteEndpoint,
               let index = relays.firstIndex(where: { $0.id == id }) {
                let address = "\(host)".split(separator: "%").first.map(String.init) ?? "\(host)"
                relays[index].base = URL(string: "http://\(address):\(port)")
                onChange?()
            }
            connection.cancel()
            resolving[id] = nil
        case .failed, .cancelled:
            resolving[id] = nil
        default:
            break
        }
    }
}

enum PairingStore {
    private static let service = "dev.flybyflo.PencilBrowser.relay"
    private static let lastKey = "lastRelayId"

    static var lastRelayId: String? {
        get { UserDefaults.standard.string(forKey: lastKey) }
        set { UserDefaults.standard.set(newValue, forKey: lastKey) }
    }

    static func token(for id: String) -> String? {
        var result: CFTypeRef?
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: id,
            kSecReturnData as String: true,
        ]
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func save(token: String, for id: String) {
        let match: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: id,
        ]
        SecItemDelete(match as CFDictionary)
        var item = match
        item[kSecValueData as String] = Data(token.utf8)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(item as CFDictionary, nil)
    }
}
