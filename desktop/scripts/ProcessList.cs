// Read process IDs, parent IDs and creation times only. No process names or arguments leave the helper.
using System;
using System.Runtime.InteropServices;
using System.Text;

internal static class ProcessList {
    const uint SnapProcesses = 2;
    const uint QueryLimitedInformation = 0x1000;
    const int NoMoreFiles = 18;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Entry {
        public uint size, usage, id;
        public UIntPtr heap;
        public uint module, threads, parent;
        public int priority;
        public uint flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string name;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool Process32First(IntPtr snapshot, ref Entry entry);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool Process32Next(IntPtr snapshot, ref Entry entry);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetProcessTimes(IntPtr process, out long created, out long exited, out long kernel, out long user);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr handle);

    [DllImport("kernel32.dll")]
    static extern uint GetCurrentProcessId();
    [DllImport("kernel32.dll")]
    static extern void GetSystemTimePreciseAsFileTime(out long time);

    // Preserve inaccessible rows. Zero signals that the caller cannot verify
    // this PID. A process born after the snapshot may have reused a PID.
    static long Start(uint pid, long cutoff) {
        if (pid == 0) return 0;
        var handle = OpenProcess(QueryLimitedInformation, false, pid);
        if (handle == IntPtr.Zero) return 0;
        try {
            long created, exited, kernel, user;
            return GetProcessTimes(handle, out created, out exited, out kernel, out user) && created <= cutoff ? created : 0;
        } finally { CloseHandle(handle); }
    }

    static int Main() {
        long cutoff;
        GetSystemTimePreciseAsFileTime(out cutoff);
        var snapshot = CreateToolhelp32Snapshot(SnapProcesses, 0);
        if (snapshot == new IntPtr(-1)) return 1;
        var rows = new StringBuilder();
        int count = 0;
        try {
            var entry = new Entry { size = (uint)Marshal.SizeOf(typeof(Entry)) };
            if (!Process32First(snapshot, ref entry)) return 1;
            do {
                rows.Append(entry.id).Append(' ').Append(entry.parent).Append(' ').AppendLine(Start(entry.id, cutoff).ToString());
                count++;
            } while (Process32Next(snapshot, ref entry));
            if (Marshal.GetLastWin32Error() != NoMoreFiles) return 1;
        } finally { CloseHandle(snapshot); }
        Console.Write(rows.ToString());
        Console.WriteLine("count " + count + " reader " + GetCurrentProcessId());
        return 0;
    }
}
