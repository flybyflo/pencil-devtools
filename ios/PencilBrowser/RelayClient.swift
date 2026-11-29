import Foundation

struct RelayConfig: Decodable {
    let appUrl: URL
    let project: String
}

struct QueueItem: Decodable, Hashable, Identifiable, Sendable {
    enum State: String, Decodable, Sendable { case waiting, working, done, failed }
    let id: String
    let state: State
    let text: String
    let createdAt: Date
    let url: String
    let label: String
    let references: Int
}

struct RelayError: LocalizedError {
    let errorDescription: String?
}

struct RelayClient: Sendable {
    let base: URL
    let token: String

    static func fromInfoPlist() -> RelayClient {
        let info = Bundle.main.infoDictionary ?? [:]
        guard let raw = info["PencilRelay"] as? String, let base = URL(string: raw),
              let token = info["PencilToken"] as? String, !token.isEmpty
        else { fatalError("PencilRelay and PencilToken must be set in Info.plist; build with ios/install.sh") }
        return RelayClient(base: base, token: token)
    }

    func config() async throws -> RelayConfig {
        try JSONDecoder().decode(RelayConfig.self, from: try await request("config"))
    }

    func upload(_ annotation: Data) async throws -> Data {
        try await request("annotations", method: "POST", body: annotation)
    }

    func queue() async throws -> [QueueItem] {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let raw = try decoder.singleValueContainer().decode(String.self)
            return (try? Date(raw, strategy: .iso8601.year().month().day().time(includingFractionalSeconds: true))) ?? .distantPast
        }
        return try decoder.decode([QueueItem].self, from: try await request("annotations"))
    }

    func screenshot(of id: String) async throws -> Data {
        try await request("annotations/\(id)/image")
    }

    func remove(_ id: String) async throws {
        _ = try await request("annotations/\(id)", method: "DELETE")
    }

    func status(of id: String) async throws -> Data? {
        do {
            return try await request("annotations/\(id)")
        } catch let error as HTTPStatusError where error.status == 404 {
            return nil
        }
    }

    private struct HTTPStatusError: LocalizedError {
        let status: Int
        let body: String
        var errorDescription: String? { "Relay answered \(status): \(body)" }
    }

    private func request(_ path: String, method: String = "GET", body: Data? = nil) async throws -> Data {
        var request = URLRequest(url: base.appending(path: path))
        request.httpMethod = method
        request.httpBody = body
        request.timeoutInterval = 15
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if body != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else { throw HTTPStatusError(status: status, body: String(decoding: data, as: UTF8.self)) }
        return data
    }
}
