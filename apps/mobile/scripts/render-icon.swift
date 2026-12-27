import AppKit
// 앱 아이콘 — 먹색 바탕에 흰색 여는 큰따옴표. 레몬색은 앱 안의 형광에만 쓴다 (색은 src/components/palette.ts). macOS에서:
//   swiftc -O scripts/render-icon.swift -o /tmp/render-icon
//   /tmp/render-icon assets/images/icon.png 1024 quote 1a1a1a white                       # iOS·기본
//   /tmp/render-icon assets/images/android-icon-background.png 512 none 1a1a1a white
//   /tmp/render-icon assets/images/android-icon-foreground.png 512 quote transparent white 0.66   # 적응형 안전 영역
//   /tmp/render-icon assets/images/android-icon-monochrome.png 432 quote transparent black 0.66
//   /tmp/render-icon assets/images/splash-icon.png 456 quote transparent black
//   /tmp/render-icon assets/images/splash-icon-dark.png 456 quote transparent white
//   /tmp/render-icon public/icon-512.png 512 quote white black   (icon-192 192 · apple-touch-icon 180 · favicon 48 … 1.4)
// SF Symbols·Apple 글꼴은 앱 아이콘에 쓸 수 없어서(라이선스) 모양을 직접 그림. 좌표는 1024 기준, y는 위로
// usage: render-icon <out.png> <size> <kind: quote|bubble|cards|bookmark|none> <bg: transparent|white|black|rrggbb> <fg: white|black|rrggbb> [scale]
let a = CommandLine.arguments
let out = a[1]; let S = CGFloat(Double(a[2])!); let kind = a[3]; let bg = a[4]; let fgName = a[5]
let k = a.count > 6 ? CGFloat(Double(a[6])!) : 1.0   // 기호 크기 배율 (Android 안전 영역용)
let ctx = CGContext(data: nil, width: Int(S), height: Int(S), bitsPerComponent: 8, bytesPerRow: 0,
                    space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
func color(_ name: String) -> CGColor {
  let n = Int(name == "white" ? "ffffff" : name == "black" ? "000000" : name, radix: 16)!
  return CGColor(srgbRed: CGFloat(n >> 16 & 255) / 255, green: CGFloat(n >> 8 & 255) / 255, blue: CGFloat(n & 255) / 255, alpha: 1)
}
if bg != "transparent" { ctx.setFillColor(color(bg)); ctx.fill(CGRect(x: 0, y: 0, width: S, height: S)) }
let fg = color(fgName)
ctx.setFillColor(fg); ctx.setStrokeColor(fg)
// 1024 기준 좌표로 그리고 가운데 기준으로 k배
ctx.translateBy(x: S / 2, y: S / 2); ctx.scaleBy(x: S / 1024 * k, y: S / 1024 * k); ctx.translateBy(x: -512, y: -512)
func rr(_ r: CGRect, _ rad: CGFloat) -> CGPath { CGPath(roundedRect: r, cornerWidth: rad, cornerHeight: rad, transform: nil) }
switch kind {
case "quote":
  // 여는 큰따옴표 두 개 — 원 + 위로 휘는 꼬리
  for dx in [-150.0, 150.0] {
    let cx = 512 + CGFloat(dx), cy: CGFloat = 440, r: CGFloat = 105
    ctx.fillEllipse(in: CGRect(x: cx - r, y: cy - r, width: 2 * r, height: 2 * r))
    let p = CGMutablePath()
    p.move(to: CGPoint(x: cx - r, y: cy))
    p.addCurve(to: CGPoint(x: cx + 40, y: cy + 250), control1: CGPoint(x: cx - r, y: cy + 150), control2: CGPoint(x: cx - 20, y: cy + 230))
    p.addLine(to: CGPoint(x: cx + 60, y: cy + 205))
    p.addCurve(to: CGPoint(x: cx + r * 0.2, y: cy + r * 0.6), control1: CGPoint(x: cx + 10, y: cy + 180), control2: CGPoint(x: cx - 20, y: cy + 120))
    p.closeSubpath()
    ctx.addPath(p)
    ctx.fillPath()
  }
case "bubble":
  // 말풍선 — 둥근 네모 + 왼쪽 아래 꼬리
  ctx.addPath(rr(CGRect(x: 232, y: 330, width: 560, height: 400), 120))
  let t = CGMutablePath()
  t.move(to: CGPoint(x: 330, y: 380)); t.addLine(to: CGPoint(x: 290, y: 250)); t.addLine(to: CGPoint(x: 450, y: 360)); t.closeSubpath()
  ctx.addPath(t); ctx.fillPath()
case "cards":
  // 카드 두 장 — 뒤는 테두리, 앞은 채움 (플래시카드 복습)
  ctx.setLineWidth(44)
  ctx.addPath(rr(CGRect(x: 342, y: 392, width: 420, height: 300), 56)); ctx.strokePath()
  ctx.addPath(rr(CGRect(x: 262, y: 312, width: 420, height: 300), 56)); ctx.fillPath()
case "none":
  break
default:
  // 북마크 리본 (저장)
  let p = CGMutablePath()
  p.move(to: CGPoint(x: 352, y: 800)); p.addLine(to: CGPoint(x: 672, y: 800)); p.addLine(to: CGPoint(x: 672, y: 224))
  p.addLine(to: CGPoint(x: 512, y: 350)); p.addLine(to: CGPoint(x: 352, y: 224)); p.closeSubpath()
  ctx.addPath(p); ctx.fillPath()
}
let rep = NSBitmapImageRep(cgImage: ctx.makeImage()!)
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out))
