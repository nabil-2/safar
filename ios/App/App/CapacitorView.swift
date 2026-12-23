import Capacitor
import SwiftUI
import WebKit

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        SafarViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

final class SafarViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(SafarDocuments())
    }
}

@objc(SafarDocuments)
final class SafarDocuments: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SafarDocuments"
    let jsName = "SafarDocuments"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "print", returnType: CAPPluginReturnPromise)]

    @objc func print(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let webView = self?.bridge?.webView,
                  UIPrintInteractionController.isPrintingAvailable else {
                call.reject("Printing is unavailable.")
                return
            }
            let controller = UIPrintInteractionController.shared
            let info = UIPrintInfo(dictionary: nil)
            info.jobName = call.getString("title") ?? "Safar"
            info.outputType = .general
            controller.printInfo = info
            controller.printFormatter = webView.viewPrintFormatter()
            let completion: UIPrintInteractionController.CompletionHandler = { _, _, error in
                if let error = error {
                    call.reject("Unable to print.", nil, error)
                } else {
                    call.resolve()
                }
            }
            if UIDevice.current.userInterfaceIdiom == .pad {
                let origin = CGRect(x: webView.bounds.midX, y: webView.bounds.midY, width: 1, height: 1)
                controller.present(from: origin, in: webView, animated: true, completionHandler: completion)
            } else {
                controller.present(animated: true, completionHandler: completion)
            }
        }
    }
}
