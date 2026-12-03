// Embeddings de phrases sur le Mac, sans réseau ni modèle Claude (framework NaturalLanguage d'Apple).
// Entrée : une ligne JSON par texte {"id":"…","text":"…"} sur stdin. Sortie : une ligne JSON par texte
// {"id":"…","v":[…]} (vecteur normé, 640 dimensions en français), ou {"id":"…","v":null} si le texte est vide.
// Compilation : swiftc -O embed.swift -o embed   (fait par install.sh ; le binaire n'est pas versionné)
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
