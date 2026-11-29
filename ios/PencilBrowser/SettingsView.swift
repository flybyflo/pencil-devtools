import SwiftUI

struct SettingsView: View {
    @Bindable var settings: BrowserSettings
    let currentPage: (title: String, url: URL)?
    let directory: RelayDirectory
    let pair: (DiscoveredRelay) async -> String?
    let use: (DiscoveredRelay) -> Void
    let open: (URL) -> Void
    let signOutEverywhere: () async -> Void
    let closed: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var newName = ""
    @State private var newAddress = ""
    @State private var confirmingSignOut = false
    @State private var signedOut = false
    @State private var pairingId: String?
    @State private var pairingProblem: String?

    var body: some View {
        NavigationStack {
            Form {
                macsSection
                librarySection
                Section {
                    Toggle("Request desktop websites", isOn: $settings.desktopSites)
                } header: {
                    Text("Browser")
                } footer: {
                    Text("Many UI libraries show more of their components in desktop mode.")
                }
                accountsSection
            }
            .navigationTitle("Settings")
            .onDisappear(perform: closed)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { EditButton() }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done", systemImage: "checkmark") { dismiss() }
                }
            }
        }
    }

    private var macsSection: some View {
        Section {
            if directory.relays.isEmpty {
                Label("Looking for Macs running the relay…", systemImage: "antenna.radiowaves.left.and.right")
                    .foregroundStyle(.secondary)
            }
            ForEach(directory.relays) { relay in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(relay.mac)
                        Text(relay.project).font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                    if relay.id == directory.connectedId {
                        Label("Connected", systemImage: "checkmark.circle.fill").foregroundStyle(.green).labelStyle(.titleAndIcon)
                    } else if directory.isPaired(relay) {
                        Button("Use") {
                            use(relay)
                            dismiss()
                        }
                    } else if pairingId == relay.id {
                        Label("Allow it on the Mac…", systemImage: "hourglass").foregroundStyle(.secondary)
                    } else {
                        Button("Pair") {
                            Task {
                                pairingId = relay.id
                                pairingProblem = await pair(relay)
                                pairingId = nil
                                if pairingProblem == nil { dismiss() }
                            }
                        }
                        .disabled(relay.base == nil || pairingId != nil)
                    }
                }
            }
            if let pairingProblem {
                Text(pairingProblem).foregroundStyle(.red)
            }
        } header: {
            Text("Macs")
        } footer: {
            Text("Start relay/pencil-relay in your project on a Mac on the same Wi-Fi. Pairing asks you to allow this iPad on the Mac, once per Mac.")
        }
    }

    private var librarySection: some View {
        Section {
            ForEach(settings.library) { site in
                Button {
                    open(site.url)
                    dismiss()
                } label: {
                    LabeledContent(site.name, value: site.url.host() ?? site.url.absoluteString)
                }
                .tint(.primary)
            }
            .onDelete { settings.library.remove(atOffsets: $0) }
            .onMove { settings.library.move(fromOffsets: $0, toOffset: $1) }

            if let page = currentPage, !settings.contains(page.url) {
                Button("Add \(page.title)", systemImage: "plus") {
                    settings.add(name: page.title, url: page.url)
                }
            }
            HStack {
                TextField("Name", text: $newName)
                TextField("ui.example.com", text: $newAddress)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Button("Add") { addTyped() }
                    .disabled(newAddress.isEmpty)
            }
        } header: {
            Text("Library")
        } footer: {
            Text("Your go-to UI sites. They're also in the Library menu next to the address bar.")
        }
    }

    private var accountsSection: some View {
        Section {
            Button("Sign in to X", systemImage: "person.crop.circle") {
                if let url = URL(string: "https://x.com/i/flow/login") { open(url) }
                dismiss()
            }
            Button(signedOut ? "Signed out" : "Sign out of all websites", systemImage: "rectangle.portrait.and.arrow.right", role: .destructive) {
                confirmingSignOut = true
            }
            .disabled(signedOut)
            .confirmationDialog("Sign out of all websites?", isPresented: $confirmingSignOut, titleVisibility: .visible) {
                Button("Sign Out", role: .destructive) {
                    Task {
                        await signOutEverywhere()
                        signedOut = true
                    }
                }
            } message: {
                Text("This clears cookies and website data in the reference browser.")
            }
        } header: {
            Text("Accounts")
        } footer: {
            Text("Sign in once in the reference browser and you stay signed in across launches.")
        }
    }

    private func addTyped() {
        let raw = newAddress.trimmingCharacters(in: .whitespaces)
        guard let url = URL(string: raw.hasPrefix("http") ? raw : "https://\(raw)"), url.host() != nil else { return }
        let name = newName.trimmingCharacters(in: .whitespaces)
        settings.add(name: name.isEmpty ? (url.host() ?? raw) : name, url: url)
        newName = ""
        newAddress = ""
    }
}
