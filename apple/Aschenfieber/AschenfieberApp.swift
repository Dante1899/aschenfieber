import SwiftUI
#if os(iOS)
import AVFoundation
#endif

/// Aschenfieber – Hülle für iOS, iPadOS und macOS.
/// Das Spiel selbst liegt als eine einzige HTML-Datei im Bundle (Ordner „Game“) und läuft in einer WKWebView.
@main
struct AschenfieberApp: App {
    init() {
        #if os(iOS)
        // Ton auch bei stumm geschaltetem Klingelschalter
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
        try? AVAudioSession.sharedInstance().setActive(true)
        #endif
    }

    var body: some Scene {
        WindowGroup {
            GameView()
                .ignoresSafeArea()
                .background(Color.black)
                #if os(iOS)
                .statusBarHidden(true)
                .persistentSystemOverlays(.hidden)
                .defersSystemGestures(on: .all)
                #else
                .frame(minWidth: 960, minHeight: 540)
                #endif
        }
        #if os(macOS)
        .windowStyle(.hiddenTitleBar)
        .commands { CommandGroup(replacing: .newItem) {} }
        #endif
    }
}
