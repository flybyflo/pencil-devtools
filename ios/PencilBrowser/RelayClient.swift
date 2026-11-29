import Foundation

struct RelayConfig: Decodable {
    let appUrl: URL
    let project: String
}

private struct PairReply: Decodable {
    let id: String
    let token: String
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

    static func pair(base: URL, device: String) async throws -> (id: String, token: String) {
        var request = URLRequest(url: base.appending(path: "pair"))
        request.httpMethod = "POST"
        request.timeoutInterval = 75
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["device": device])
        let (data, response) = try await URLSession.shared.data(for: request)
        switch (response as? HTTPURLResponse)?.statusCode {
        case 200:
            let reply = try JSONDecoder().decode(PairReply.self, from: data)
            return (reply.id, reply.token)
        case 403: throw RelayError(errorDescription: "The Mac didn't allow it.")
        case 409: throw RelayError(errorDescription: "The Mac is already showing a pairing request.")
        default: throw RelayError(errorDescription: "Pairing failed: \(String(decoding: data, as: UTF8.self))")
        }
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
