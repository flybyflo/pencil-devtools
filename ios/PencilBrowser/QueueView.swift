import SwiftUI

@MainActor
@Observable
final class QueueModel {
    private(set) var items: [QueueItem] = []
    private(set) var problem: String?
    private(set) var screenshots: [String: UIImage] = [:]
    private let client: @MainActor () -> RelayClient?

    init(client: @escaping @MainActor () -> RelayClient?) {
        self.client = client
    }

    var active: [QueueItem] { items.filter { $0.state == .waiting || $0.state == .working } }
    var past: [QueueItem] { items.filter { $0.state == .done || $0.state == .failed } }

    func refresh() async {
        guard let relay = client() else {
            problem = "Not connected to a Mac."
            return
        }
        do {
            items = try await relay.queue()
            problem = nil
        } catch {
            problem = error.localizedDescription
        }
    }

    func remove(_ item: QueueItem) async {
        items.removeAll { $0.id == item.id }
        try? await client()?.remove(item.id)
        await refresh()
    }

    func loadScreenshot(_ id: String) async {
        guard screenshots[id] == nil, let relay = client(), let data = try? await relay.screenshot(of: id), let image = UIImage(data: data) else { return }
        screenshots[id] = image.preparingThumbnail(of: CGSize(width: 900, height: 900 * image.size.height / max(image.size.width, 1))) ?? image
    }
}

struct QueueView: View {
    let model: QueueModel
    let close: () -> Void

    var body: some View {
        NavigationStack {
            List {
                if let problem = model.problem {
                    Label(problem, systemImage: "wifi.exclamationmark").foregroundStyle(.secondary)
                }
                Section("In progress") {
                    if model.active.isEmpty {
                        Text("Nothing waiting. Draw and squeeze to send a note.").foregroundStyle(.secondary)
                    }
                    ForEach(model.active) { row($0) }
                }
                Section("Past") {
                    ForEach(model.past) { row($0) }
                }
            }
            .scrollContentBackground(.hidden)
            .refreshable { await model.refresh() }
            .navigationTitle("Requests")
            .navigationDestination(for: QueueItem.self) { item in
                QueueDetail(model: model, item: item)
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Close", systemImage: "xmark", action: close)
                }
            }
        }
        .task {
            while !Task.isCancelled {
                await model.refresh()
                try? await Task.sleep(for: .seconds(2))
            }
        }
    }

    private func row(_ item: QueueItem) -> some View {
        NavigationLink(value: item) {
            HStack(spacing: 12) {
                Thumbnail(image: model.screenshots[item.id])
                    .task { await model.loadScreenshot(item.id) }
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        StateIcon(state: item.state)
                        Text(item.label).font(.subheadline.weight(.semibold)).lineLimit(1)
                    }
                    Text(item.text).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                    Text(item.createdAt, format: .relative(presentation: .named)).font(.caption2).foregroundStyle(.tertiary)
                }
            }
            .padding(.vertical, 2)
        }
        .swipeActions {
            Button(item.state == .waiting ? "Cancel" : "Remove", systemImage: "trash", role: .destructive) {
                Task { await model.remove(item) }
            }
        }
    }
}

private struct QueueDetail: View {
    let model: QueueModel
    let item: QueueItem
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let image = model.screenshots[item.id] {
                    Image(uiImage: image).resizable().scaledToFit().clipShape(.rect(cornerRadius: 16))
                }
                Label(item.text, systemImage: StateIcon.symbol(for: item.state)).font(.body)
                LabeledContent("Marked", value: item.label)
                if item.references > 0 { LabeledContent("References", value: "\(item.references)") }
                LabeledContent("Page", value: item.url)
                LabeledContent("Sent") { Text(item.createdAt, format: .dateTime.hour().minute().second()) }
            }
            .padding()
        }
        .navigationTitle(item.label)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button(item.state == .waiting ? "Cancel" : "Remove", systemImage: "trash", role: .destructive) {
                    Task {
                        await model.remove(item)
                        dismiss()
                    }
                }
            }
        }
        .task { await model.loadScreenshot(item.id) }
    }
}

private struct Thumbnail: View {
    let image: UIImage?

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 10).fill(.quaternary)
            if let image {
                Image(uiImage: image).resizable().scaledToFill()
            }
        }
        .frame(width: 72, height: 50)
        .clipShape(.rect(cornerRadius: 10))
    }
}

private struct StateIcon: View {
    let state: QueueItem.State

    var body: some View {
        if state == .working {
            ProgressView().controlSize(.mini)
        } else {
            Image(systemName: Self.symbol(for: state)).foregroundStyle(color).font(.caption)
        }
    }

    private var color: Color {
        switch state {
        case .waiting: .secondary
        case .working: .blue
        case .done: .green
        case .failed: .red
        }
    }

    static func symbol(for state: QueueItem.State) -> String {
        switch state {
        case .waiting: "clock"
        case .working: "ellipsis.circle"
        case .done: "checkmark.circle.fill"
        case .failed: "exclamationmark.triangle.fill"
        }
    }
}
