// kakao-reader: KakaoTalk 접근성 트리를 읽기 전용으로 한 번 읽고 Native Messaging으로 돌려준다.
// 클릭·스크롤·키 입력·메시지 전송을 하지 않고 속성 조회만 한다. 읽은 본문은 stdout 응답 외에 어디에도 쓰지 않는다.
// ADR 0021, TSD 4-3.
import AppKit
import ApplicationServices
import Foundation
import Network

let kakaoBundleId = "com.kakao.KakaoTalkMac"
/// 친구 목록 등 대화방이 아닌 메인 창의 제목
let mainWindowTitle = "카카오톡"
let maxNodes = 20_000
let maxRows = 2_000
let maxDepth = 14
let textRoles: Set<String> = ["AXStaticText", "AXTextArea", "AXTextField"]

// MARK: - 접근성 속성 조회 (읽기 전용)

func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success else { return nil }
    return value
}

func stringAttribute(_ element: AXUIElement, _ name: String) -> String? {
    attribute(element, name) as? String
}

func children(of element: AXUIElement) -> [AXUIElement] {
    (attribute(element, kAXChildrenAttribute) as? [AXUIElement]) ?? []
}

func frame(of element: AXUIElement) -> CGRect? {
    guard let position = attribute(element, kAXPositionAttribute),
        let size = attribute(element, kAXSizeAttribute),
        CFGetTypeID(position) == AXValueGetTypeID(),
        CFGetTypeID(size) == AXValueGetTypeID()
    else { return nil }
    var point = CGPoint.zero
    var dimensions = CGSize.zero
    guard AXValueGetValue(position as! AXValue, .cgPoint, &point),
        AXValueGetValue(size as! AXValue, .cgSize, &dimensions)
    else { return nil }
    return CGRect(origin: point, size: dimensions)
}

// MARK: - 대화방 창과 메시지 행 찾기

func chatWindow(of app: AXUIElement) -> AXUIElement? {
    let windows = (attribute(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []
    let chats = windows.filter {
        let title = stringAttribute($0, kAXTitleAttribute) ?? ""
        return !title.isEmpty && title != mainWindowTitle
    }
    if let focused = attribute(app, kAXFocusedWindowAttribute),
        let match = chats.first(where: { CFEqual($0, focused) })
    {
        return match
    }
    return chats.first
}

/// 창 안에서 `AXRow` 자식이 가장 많은 요소를 메시지 목록으로 본다.
func messageList(in window: AXUIElement) -> (list: AXUIElement, rows: [AXUIElement])? {
    var best: (list: AXUIElement, rows: [AXUIElement])?
    var visited = 0
    func visit(_ element: AXUIElement, depth: Int) {
        guard visited < maxNodes, depth <= maxDepth else { return }
        visited += 1
        let kids = children(of: element)
        let rows = kids.filter { stringAttribute($0, kAXRoleAttribute) == "AXRow" }
        if rows.count > (best?.rows.count ?? 0) { best = (element, rows) }
        for kid in kids { visit(kid, depth: depth + 1) }
    }
    visit(window, depth: 0)
    return best
}

struct TextItem {
    let text: String
    let frame: CGRect?
}

func texts(in row: AXUIElement) -> [TextItem] {
    var items: [TextItem] = []
    var visited = 0
    func visit(_ element: AXUIElement, depth: Int) {
        guard visited < maxNodes, depth <= maxDepth else { return }
        visited += 1
        if let role = stringAttribute(element, kAXRoleAttribute), textRoles.contains(role) {
            if let value = stringAttribute(element, kAXValueAttribute) {
                let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
                if !trimmed.isEmpty { items.append(TextItem(text: trimmed, frame: frame(of: element))) }
            }
            return
        }
        for kid in children(of: element) { visit(kid, depth: depth + 1) }
    }
    visit(row, depth: 0)
    return items
}

// MARK: - 읽기

func failure(_ reason: String) -> [String: Any] {
    ["ok": false, "reason": reason]
}

func readChat() -> [String: Any] {
    guard let running = NSWorkspace.shared.runningApplications.first(where: { $0.bundleIdentifier == kakaoBundleId })
    else { return failure("not_running") }
    // 권한 요청 창을 띄우지 않고 허용 여부만 확인한다.
    guard AXIsProcessTrusted() else { return failure("no_permission") }

    let app = AXUIElementCreateApplication(running.processIdentifier)
    AXUIElementSetMessagingTimeout(app, 2)
    guard let window = chatWindow(of: app), let found = messageList(in: window), !found.rows.isEmpty else {
        return failure("no_chat_window")
    }
    let area = frame(of: found.list)
    let rows: [[String: Any]] = found.rows.prefix(maxRows).compactMap { row in
        let items = texts(in: row)
        if items.isEmpty { return nil }
        var result: [String: Any] = ["texts": items.map(\.text)]
        // 가장 긴 텍스트를 말풍선 본문으로 보고 그 위치로 보낸/받은 쪽을 추정한다.
        if let area,
            let body = items.max(by: { $0.text.count < $1.text.count }),
            let bodyFrame = body.frame
        {
            result["x"] = bodyFrame.minX - area.minX
            result["width"] = bodyFrame.width
        }
        return result
    }
    var read: [String: Any] = [
        "roomTitle": stringAttribute(window, kAXTitleAttribute) ?? "",
        "rows": rows,
    ]
    if let area { read["areaWidth"] = area.width }
    return ["ok": true, "read": read]
}

// MARK: - 구조 점검(--structure): 역할과 개수만 출력하고 텍스트 값은 출력하지 않는다.

func dumpStructure() {
    guard let running = NSWorkspace.shared.runningApplications.first(where: { $0.bundleIdentifier == kakaoBundleId })
    else { print("not_running"); return }
    guard AXIsProcessTrusted() else { print("no_permission"); return }
    let app = AXUIElementCreateApplication(running.processIdentifier)
    AXUIElementSetMessagingTimeout(app, 2)
    guard let window = chatWindow(of: app) else { print("no_chat_window"); return }
    var visited = 0
    func visit(_ element: AXUIElement, depth: Int) {
        guard visited < 400, depth <= 8 else { return }
        visited += 1
        let role = stringAttribute(element, kAXRoleAttribute) ?? "?"
        let subrole = stringAttribute(element, kAXSubroleAttribute) ?? ""
        let kids = children(of: element)
        let valueLength = stringAttribute(element, kAXValueAttribute)?.count
        let hasFrame = frame(of: element) != nil
        let detail = [
            subrole.isEmpty ? nil : "subrole=\(subrole)",
            "children=\(kids.count)",
            valueLength.map { "valueLength=\($0)" },
            hasFrame ? "frame" : nil,
        ].compactMap { $0 }.joined(separator: " ")
        print(String(repeating: "  ", count: depth) + role + " " + detail)
        for kid in kids.prefix(6) { visit(kid, depth: depth + 1) }
    }
    visit(window, depth: 0)
}

// MARK: - Native Messaging (길이 4바이트 + JSON, stdin/stdout)

func readRequest() -> [String: Any]? {
    let header = FileHandle.standardInput.readData(ofLength: 4)
    guard header.count == 4 else { return nil }
    let length = header.withUnsafeBytes { $0.loadUnaligned(as: UInt32.self) }
    guard length > 0, length < 1_024 else { return nil }
    let body = FileHandle.standardInput.readData(ofLength: Int(length))
    return (try? JSONSerialization.jsonObject(with: body)) as? [String: Any]
}

func writeResponse(_ object: [String: Any]) {
    guard let body = try? JSONSerialization.data(withJSONObject: object) else { return }
    var length = UInt32(body.count)
    var data = Data(bytes: &length, count: 4)
    data.append(body)
    FileHandle.standardOutput.write(data)
}

// MARK: - 로컬 HTTP(--serve): 브라우저 확장 없이 /inbox가 직접 읽기를 요청한다.
// 127.0.0.1에서만 받고, 허용한 출처(Origin)의 요청만 처리한다. 아무 웹사이트나 대화를 읽어 가지 못하게 하는 장치다.

let servePort: UInt16 = 47831
let allowedOrigins: Set<String> = {
    let args = CommandLine.arguments
    var origins: Set<String> = ["http://localhost:3000", "https://localhost:3000"]
    var index = 0
    while index < args.count {
        if args[index] == "--origin", index + 1 < args.count { origins.insert(args[index + 1]) }
        index += 1
    }
    return origins
}()

func httpResponse(status: String, origin: String?, body: Data = Data()) -> Data {
    var head = "HTTP/1.1 \(status)\r\nContent-Length: \(body.count)\r\nConnection: close\r\nCache-Control: no-store\r\n"
    if let origin = origin, allowedOrigins.contains(origin) {
        head += "Access-Control-Allow-Origin: \(origin)\r\nVary: Origin\r\n"
        head += "Access-Control-Allow-Methods: POST, GET, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type, X-Popup-Read\r\n"
        head += "Access-Control-Allow-Private-Network: true\r\n"
    }
    if !body.isEmpty { head += "Content-Type: application/json\r\n" }
    head += "\r\n"
    var data = Data(head.utf8)
    data.append(body)
    return data
}

func handleHTTP(_ raw: String) -> Data {
    let lines = raw.components(separatedBy: "\r\n")
    let parts = (lines.first ?? "").split(separator: " ")
    guard parts.count >= 2 else { return httpResponse(status: "400 Bad Request", origin: nil) }
    let method = String(parts[0])
    let path = String(parts[1])
    var headers: [String: String] = [:]
    for line in lines.dropFirst() {
        guard let colon = line.firstIndex(of: ":") else { continue }
        headers[line[..<colon].lowercased()] = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
    }
    // 출처가 없거나 허용 목록 밖이면 거절한다.
    guard let origin = headers["origin"], allowedOrigins.contains(origin) else {
        return httpResponse(status: "403 Forbidden", origin: nil)
    }
    if method == "OPTIONS" { return httpResponse(status: "204 No Content", origin: origin) }
    // 폼 전송 같은 단순 요청으로는 호출할 수 없게 사용자 지정 헤더를 요구한다.
    guard headers["x-popup-read"] == "1" else { return httpResponse(status: "403 Forbidden", origin: origin) }
    if method == "GET", path == "/ping" {
        let body = (try? JSONSerialization.data(withJSONObject: ["ok": true])) ?? Data()
        return httpResponse(status: "200 OK", origin: origin, body: body)
    }
    if method == "POST", path == "/read" {
        let body = (try? JSONSerialization.data(withJSONObject: readChat())) ?? Data()
        return httpResponse(status: "200 OK", origin: origin, body: body)
    }
    return httpResponse(status: "404 Not Found", origin: origin)
}

func serve() {
    let parameters = NWParameters.tcp
    parameters.requiredLocalEndpoint = NWEndpoint.hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: servePort)!)
    guard let listener = try? NWListener(using: parameters) else {
        FileHandle.standardError.write(Data("포트 \(servePort)를 열지 못했습니다.\n".utf8))
        exit(1)
    }
    let queue = DispatchQueue(label: "kakao-reader.http")
    listener.newConnectionHandler = { connection in
        connection.start(queue: queue)
        connection.receive(minimumIncompleteLength: 1, maximumLength: 8_192) { data, _, _, _ in
            let raw = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            connection.send(content: handleHTTP(raw), completion: .contentProcessed { _ in connection.cancel() })
        }
    }
    listener.start(queue: queue)
    dispatchMain()
}

if CommandLine.arguments.contains("--structure") {
    dumpStructure()
} else if CommandLine.arguments.contains("--serve") {
    serve()
} else if let request = readRequest(), request["type"] as? String == "read" {
    writeResponse(readChat())
}
