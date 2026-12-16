// Prints the macOS thermal state (0 nominal, 1 fair, 2 serious, 3 critical); no root needed.
import Foundation
print(ProcessInfo.processInfo.thermalState.rawValue)
