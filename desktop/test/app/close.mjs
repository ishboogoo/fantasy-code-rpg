// Test only. Start both deadlines at the close request, excluding PowerShell
// startup. Holding the handle also lets us observe a very fast process exit.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";

export async function closeAndMeasure(app, label) {
  const pid = app.child.pid;
  assert.ok(Number.isSafeInteger(pid) && pid > 0);
  const script = `
    $ErrorActionPreference = 'Stop'
    $p = Get-Process -Id ${pid}
    $null = $p.Handle
    if ($p.MainWindowHandle -eq [IntPtr]::Zero) { throw 'App window missing' }
    $clock = [Diagnostics.Stopwatch]::StartNew()
    if (!$p.CloseMainWindow()) { throw 'Windows refused the close request' }
    [Console]::WriteLine('accepted')
    $hidden = $null
    while ($clock.ElapsedMilliseconds -lt 30000) {
      if ($p.WaitForExit(10)) { break }
      try {
        $p.Refresh()
        $gone = $p.MainWindowHandle -eq [IntPtr]::Zero
      } catch {
        if (!$p.HasExited) { throw }
        break
      }
      if ($gone) {
        $hidden = $clock.ElapsedMilliseconds
        break
      }
    }
    $remaining = [Math]::Max([long]0, [long](30000 - $clock.ElapsedMilliseconds))
    $exited = $p.WaitForExit([int]$remaining)
    $elapsed = $clock.ElapsedMilliseconds
    if ($exited -and $null -eq $hidden) { $hidden = $elapsed }
    @{ hiddenMs = $hidden; elapsedMs = $elapsed; exited = $exited } | ConvertTo-Json -Compress
  `;
  const native = promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, timeout: 60_000 });
  // A failed helper must never count as a successful close. Wait for its first
  // output before starting the same Node-side 30 s assertion as the other tests.
  await Promise.race([once(native.child.stdout, "data"), native]);
  const [observed, closed] = await Promise.allSettled([native, app.closed(30_000)]);
  if (observed.status === "rejected") throw observed.reason;
  const [accepted, json] = observed.value.stdout.trim().split(/\r?\n/);
  assert.equal(accepted, "accepted");
  const { hiddenMs, elapsedMs, exited } = JSON.parse(json);
  console.log(`${label} native window gone by ${hiddenMs === null ? "unknown" : hiddenMs + " ms"}, process ${exited ? "exited by" : "still running at"} ${elapsedMs} ms`);
  if (closed.status === "rejected") throw closed.reason;
  assert.equal(exited, true, `${label} process must exit within 30 s of the native request`);
  assert.ok(Number.isFinite(elapsedMs) && elapsedMs >= 0 && elapsedMs <= 30_000, `${label} native deadline exceeded`);
}
