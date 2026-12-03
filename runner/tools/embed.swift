// Sentence embeddings on the Mac, with no network and no Claude model (Apple's NaturalLanguage framework).
// Input: one JSON line per text {"id":"…","text":"…"} on stdin. Output: one JSON line per text
// {"id":"…","v":[…]} (normalized vector, 640 dimensions for French), or {"id":"…","v":null} if the text is empty.
// Compilation: swiftc -O embed.swift -o embed   (done by install.sh; the binary is not versioned)
import Foundation
import NaturalLanguage

let emb = NLEmbedding.sentenceEmbedding(for: .french)
func norm(_ v: [Double]) -> [Double] { let n = v.reduce(0) { $0 + $1 * $1 }.squareRoot(); return n > 0 ? v.map { $0 / n } : v }
while let line = readLine() {
  guard let d = line.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any], let id = o["id"] as? String else { continue }
  let text = String(((o["text"] as? String) ?? "").prefix(2000))
  var out: [String: Any] = ["id": id]
  if let e = emb, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, let v = e.vector(for: text) { out["v"] = norm(v).map { (($0 * 10000).rounded()) / 10000 } } else { out["v"] = NSNull() }
  if let j = try? JSONSerialization.data(withJSONObject: out), let s = String(data: j, encoding: .utf8) { print(s); fflush(stdout) }
}
