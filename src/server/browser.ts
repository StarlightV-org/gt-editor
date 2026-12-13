import { spawn } from "node:child_process"

export function browserCommand(url: string, platform = process.platform): [string, string[]] {
  if (platform === "win32") return ["rundll32.exe", ["url.dll,FileProtocolHandler", url]]
  if (platform === "darwin") return ["open", [url]]
  return ["xdg-open", [url]]
}

export async function openBrowser(url: string): Promise<void> {
  const [command, args] = browserCommand(url)
  await new Promise<void>((ready, reject) => {
    const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true })
    child.once("error", reject)
    child.once("spawn", () => {
      child.unref()
      ready()
    })
  })
}
