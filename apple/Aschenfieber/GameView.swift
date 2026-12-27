import SwiftUI
import WebKit
#if os(iOS)
import UIKit
#else
import AppKit
#endif

/// Zeigt das Spiel in einer WKWebView und verbindet es mit dem System:
/// Mausfang (macOS), Haptik (iOS), Pause beim Verlassen der App.
struct GameView {
    func makeCoordinator() -> GameCoordinator { GameCoordinator() }
}

#if os(iOS)
extension GameView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView { context.coordinator.makeWebView() }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
#else
extension GameView: NSViewRepresentable {
    func makeNSView(context: Context) -> WKWebView { context.coordinator.makeWebView() }
    func updateNSView(_ view: WKWebView, context: Context) {}
}
#endif

final class GameCoordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    private weak var webView: WKWebView?
    private var observers: [NSObjectProtocol] = []
    #if os(macOS)
    private var captured = false
    private var monitor: Any?
    private var timer: Timer?
    private var dx: CGFloat = 0
    private var dy: CGFloat = 0
    #endif

    func makeWebView() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        #if os(iOS)
        config.allowsInlineMediaPlayback = true
        #endif
        // Das Spiel erkennt die App an diesem Nachrichtenkanal (window.webkit.messageHandlers.game).
        config.userContentController.add(self, name: "game")

        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        #if os(iOS)
        web.isOpaque = false
        web.backgroundColor = .black
        web.scrollView.backgroundColor = .black
        web.scrollView.isScrollEnabled = false
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsLinkPreview = false
        #else
        web.underPageBackgroundColor = .black
        web.allowsMagnification = false
        #endif
        webView = web

        if let url = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Game") {
            web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        } else {
            web.loadHTMLString("<body style='background:#000;color:#ccc;font:16px -apple-system;padding:40px'>Game/index.html fehlt im Bundle. Bitte zuerst <code>node tools/build.mjs</code> ausführen.</body>", baseURL: nil)
        }

        // Beim Verlassen der App pausieren und die Maus freigeben
        let center = NotificationCenter.default
        #if os(iOS)
        let resign = UIApplication.willResignActiveNotification
        #else
        let resign = NSApplication.didResignActiveNotification
        #endif
        observers.append(center.addObserver(forName: resign, object: nil, queue: .main) { [weak self] _ in
            self?.webView?.evaluateJavaScript("window.__nativePause && window.__nativePause()", completionHandler: nil)
            #if os(macOS)
            self?.setCapture(false)
            #endif
        })
        return web
    }

    deinit {
        observers.forEach { NotificationCenter.default.removeObserver($0) }
    }

    // MARK: Nachrichten aus dem Spiel

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "capture":
            #if os(macOS)
            setCapture((body["on"] as? Bool) ?? false)
            #endif
        case "haptic":
            #if os(iOS)
            let style: UIImpactFeedbackGenerator.FeedbackStyle
            switch body["style"] as? String {
            case "heavy": style = .heavy
            case "medium": style = .medium
            default: style = .light
            }
            UIImpactFeedbackGenerator(style: style).impactOccurred()
            #endif
        default:
            break
        }
    }

    // Nur die eigene Datei darf geladen werden; alles andere wird abgelehnt.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.isFileURL == true ? .allow : .cancel)
    }

    // MARK: Mausfang (macOS)
    // WKWebView kennt in Apps keine Pointer-Lock-Schnittstelle. Darum wird der Zeiger hier selbst
    // versteckt und festgehalten; die Mausbewegung geht gebündelt an window.__nativeLook(dx, dy).

    #if os(macOS)
    private func setCapture(_ on: Bool) {
        guard on != captured else { return }
        captured = on
        if on {
            webView?.window?.acceptsMouseMovedEvents = true
            if let web = webView { web.window?.makeFirstResponder(web) }
            CGAssociateMouseAndMouseCursorPosition(0)
            NSCursor.hide()
            monitor = NSEvent.addLocalMonitorForEvents(matching: [.mouseMoved, .leftMouseDragged, .rightMouseDragged, .otherMouseDragged]) { [weak self] event in
                self?.dx += event.deltaX
                self?.dy += event.deltaY
                return event
            }
            let t = Timer(timeInterval: 1.0 / 120.0, repeats: true) { [weak self] _ in self?.flush() }
            RunLoop.main.add(t, forMode: .common)
            timer = t
        } else {
            CGAssociateMouseAndMouseCursorPosition(1)
            NSCursor.unhide()
            if let m = monitor { NSEvent.removeMonitor(m) }
            monitor = nil
            timer?.invalidate()
            timer = nil
            dx = 0
            dy = 0
        }
    }

    private func flush() {
        guard captured, dx != 0 || dy != 0 else { return }
        let js = "window.__nativeLook && window.__nativeLook(\(dx), \(dy))"
        dx = 0
        dy = 0
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }
    #endif
}
