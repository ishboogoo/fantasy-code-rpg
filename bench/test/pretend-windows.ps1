# Builds a stand-in claude.exe where the Claude desktop app keeps the real one. For the rehearsal on a cloud computer only.
$ErrorActionPreference = "Stop"
$to = Join-Path $env:APPDATA "Claude\claude-code\9.9.9"
New-Item -ItemType Directory -Force $to | Out-Null
$script = (Join-Path $PSScriptRoot "pretend-claude.mjs").Replace("\", "\\")
$code = @"
using System; using System.Diagnostics;
class P { static int Main() {
  string l = Environment.CommandLine.TrimStart(); int i = l[0] == '"' ? l.IndexOf('"', 1) + 1 : (l.IndexOf(' ') < 0 ? l.Length : l.IndexOf(' '));
  var s = new ProcessStartInfo("node", "\"$script\" " + l.Substring(i)) { UseShellExecute = false };
  s.EnvironmentVariables["PRETEND_LIMITS"] = Environment.GetEnvironmentVariable("NODE_OPTIONS") ?? "";
  s.EnvironmentVariables.Remove("NODE_OPTIONS");
  var p = Process.Start(s); p.WaitForExit(); return p.ExitCode;
} }
"@
Add-Type -TypeDefinition $code -OutputAssembly (Join-Path $to "claude.exe") -OutputType ConsoleApplication
