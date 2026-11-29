import Foundation

struct RelayConfig: Decodable, Sendable {
    let appUrl: URL
    let project: String
    let projectKey: String
    let id: String
    let mac: String
    let macs: [URL]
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

    func config() async throws -> RelayConfig {
        try JSONDecoder().decode(RelayConfig.self, from: try await request("config", timeout: 4))
    }

    func upload(_ annotation: Data) async throws -> Data {
        do {
            return try await request("annotations", method: "POST", body: annotation)
        } catch let error as HTTPStatusError where error.status == 409 {
            throw RelayError(errorDescription: "The Mac switched projects. Wait for the new page, or pull down to reload, then draw the note again.")
        }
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

    private func request(_ path: String, method: String = "GET", body: Data? = nil, timeout: TimeInterval = 15) async throws -> Data {
        var request = URLRequest(url: base.appending(path: path))
        request.httpMethod = method
        request.httpBody = body
        request.timeoutInterval = timeout
        request.setValue("1", forHTTPHeaderField: "X-Pencil")
        if body != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else { throw HTTPStatusError(status: status, body: String(decoding: data, as: UTF8.self)) }
        return data
    }
}
