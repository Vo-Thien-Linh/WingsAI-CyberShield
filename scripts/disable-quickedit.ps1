# Disable Windows Console QuickEdit Mode for the current console window
# so accidental mouse clicks inside a service CMD window never freeze the server.
if ($env:OS -ne 'Windows_NT') { exit 0 }

$code = @'
using System;
using System.Runtime.InteropServices;

public static class WinConsoleMode {
    const int STD_INPUT_HANDLE = -10;
    const uint ENABLE_QUICK_EDIT_MODE = 0x0040;
    const uint ENABLE_EXTENDED_FLAGS = 0x0080;

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr GetStdHandle(int nStdHandle);

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetConsoleMode(IntPtr hConsoleHandle, out uint lpMode);

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetConsoleMode(IntPtr hConsoleHandle, uint dwMode);

    public static void DisableQuickEdit() {
        IntPtr handle = GetStdHandle(STD_INPUT_HANDLE);
        if (handle == IntPtr.Zero || handle == new IntPtr(-1)) return;
        uint mode;
        if (!GetConsoleMode(handle, out mode)) return;
        mode &= ~ENABLE_QUICK_EDIT_MODE;
        mode |= ENABLE_EXTENDED_FLAGS;
        SetConsoleMode(handle, mode);
    }
}
'@

try {
    if (-not ('WinConsoleMode' -as [type])) {
        Add-Type -TypeDefinition $code -ErrorAction Stop
    }
    [WinConsoleMode]::DisableQuickEdit()
} catch {
    # Ignore if no interactive console is attached
}
exit 0
